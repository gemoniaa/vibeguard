// Runs the desktop app's own check engine on a downloaded project. Files are only read, never run.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Problem } from "./server.js";
import { addScan, reportHtml } from "../engine/dashboard/history.js";
import { ASSISTANTS, buildBatchPrompt, buildPrompt, mark, verify } from "../engine/patcher/src/fixmate.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const auditor = path.join(root, "engine/auditor/src/index.js");

/**
 * A small, clean set of settings for the programs we start: nothing secret from the server.
 * On the web server there is no git or npm, so the ones installed with the website are used.
 */
function toolbox(work) {
  const keep = ["PATH", "Path", "SystemRoot", "ComSpec", "PATHEXT", "TEMP", "TMP", "HTTPS_PROXY", "SSL_CERT_FILE"];
  const env = Object.fromEntries(keep.filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
  Object.assign(env, { HOME: work, GIT_TERMINAL_PROMPT: "0", npm_config_cache: path.join(work, "npm"), npm_config_update_notifier: "false", npm_config_registry: "https://registry.npmjs.org/" });
  if (process.env.SSL_CERT_FILE) env.GIT_SSL_CAINFO = process.env.SSL_CERT_FILE;
  if (process.platform === "win32") return env; // your own computer while testing

  const bin = path.join(work, "bin");
  fs.mkdirSync(bin);
  const git = path.join(root, "node_modules/dugite/git");
  if (fs.existsSync(path.join(git, "bin/git"))) {
    fs.symlinkSync(path.join(git, "bin/git"), path.join(bin, "git"));
    fs.symlinkSync(path.join(git, "libexec/git-core/git-remote-http"), path.join(bin, "git-remote-https"));
    env.GIT_EXEC_PATH = bin;
    env.GIT_TEMPLATE_DIR = "";
    env.GIT_SSL_CAINFO ||= path.join(git, "ssl/cacert.pem");
  }
  const npm = path.join(root, "node_modules/npm/bin/npm-cli.js");
  if (fs.existsSync(npm)) fs.writeFileSync(path.join(bin, "npm"), `#!/bin/sh\nexec "${process.execPath}" "${npm}" "$@"\n`, { mode: 0o755 });
  env.PATH = `${bin}:${env.PATH || "/usr/bin:/bin"}`;
  return env;
}

function run(cmd, args, { env, cwd, onLine, timeout }) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { env, cwd, shell: false, timeout });
    let rest = "";
    const feed = (data) => {
      const lines = (rest + data).split("\n");
      rest = lines.pop();
      for (const line of lines) onLine?.(line.replace(/\r$/, ""));
    };
    child.stdout.on("data", (d) => feed(d.toString()));
    child.stderr.on("data", (d) => feed(d.toString()));
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });
}

// the web server stops a request after 300 seconds, so every step gets only what is left of this
const BUDGET = 285000;

async function download(repo, token, dir, env) {
  const login = "AUTHORIZATION: basic " + Buffer.from(`x-access-token:${token}`).toString("base64");
  // symlinks stay plain text, so a project cannot point the check at files outside itself
  let why = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    why = [];
    const code = await run("git", ["-c", "core.symlinks=false", "-c", "core.hooksPath=/dev/null", "clone", "--quiet", "--single-branch", `https://github.com/${repo}.git`, dir], {
      env: token ? { ...env, GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "http.extraheader", GIT_CONFIG_VALUE_0: login } : env, timeout: 60000,
      onLine: (line) => why.push(line),
    });
    if (code === 0) return;
    fs.rmSync(dir, { recursive: true, force: true });
  }
  // for the server log only: the sign-in is never part of git's messages, and is removed anyway
  console.error(`Download failed: ${why.slice(-5).join(" | ").replaceAll(login, "[hidden]")}`);
  if (why.some((l) => /authentication failed|could not read username|403|401/i.test(l))) throw new Problem("GitHub did not allow the download. Disconnect GitHub in Settings and connect it again.", 403);
  throw new Problem("Could not download your project. Please try again.", 502);
}

/**
 * The check itself. `repo` null means the sample app. `last` is this person's previous check of the
 * same project and `marks` what they copied prompts for; both come from their own browser.
 */
export async function check({ repo, token, last, marks = [], onLine }) {
  const started = Date.now();
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "vg-"));
  try {
    const env = toolbox(work);
    let dir = path.join(root, "engine/demo-app");
    if (repo) {
      onLine?.("STEP Downloading your project");
      dir = path.join(work, "repo");
      await download(repo, token, dir, env);
    }
    const out = path.join(work, "findings.json");
    const args = [auditor, "--out", out, "--target", dir, ...(repo ? ["--deps"] : [])];
    const code = await run(process.execPath, args, { env: { ...env, VG_PROGRESS: "1" }, cwd: work, timeout: Math.max(20000, BUDGET - (Date.now() - started)), onLine });
    if (code !== 0 || !fs.existsSync(out)) throw new Problem("The check could not finish. Please try again.", 500);
    const report = JSON.parse(fs.readFileSync(out, "utf8"));
    const project = repo || "demo-app";
    if (!repo) report.target = "demo-app";

    const file = path.join(work, "history.json");
    if (last?.project === project && Array.isArray(last.findings)) fs.writeFileSync(file, JSON.stringify([last]));
    const entry = addScan(file, project, report);
    report.scan = { id: entry.id, gone: entry.gone, fresh: entry.fresh };
    report.canUndo = false;

    const mine = (Array.isArray(marks) ? marks : []).filter((m) => m?.project === project).slice(0, 200);
    const extra = {
      entry, html: reportHtml(entry),
      assistants: Object.entries(ASSISTANTS).map(([id, [label, note]]) => ({ id, label, note })),
      marks: mine.map((m) => ({ key: m.key, title: m.title, file: m.file, status: verify(m, report, project) })),
      prompts: Object.fromEntries(report.findings.slice(0, 150).map((f) => {
        const old = mine.find((m) => m.key === `${f.rule}|${f.file}|${f.title}`);
        const previous = !!old && verify(old, report, project) === "unresolved";
        return [f.id, { prompt: buildPrompt({ finding: f, root: dir, assistant: "other", stack: report.stack?.detected, previous }), record: mark(f, report, project) }];
      })),
    };
    return { report, extra };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

const script = (name) => path.join(root, "engine", name);
const prompts = (left, stack) => Object.fromEntries(Object.keys(ASSISTANTS).map((assistant) => [assistant, left.length ? buildBatchPrompt({ findings: left, stack, assistant }) : ""]));

/** "Fix my app" on a project: the desktop app's own fixer. It opens a pull request; nothing of theirs is run. */
export async function fix({ repo, token, jwt, device, keys = {}, emit }) {
  const started = Date.now(), left = (ms) => Math.max(20000, ms - (Date.now() - started));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "vg-"));
  try {
    const env = toolbox(work);
    emit({ type: "log", line: "STEP Downloading your project" });
    const dir = path.join(work, "repo");
    await download(repo, token, dir, env);
    const data = path.join(work, "data"), home = path.join(work, "home");
    fs.mkdirSync(home);
    fs.writeFileSync(path.join(home, "device-id"), device); // accounts in one browser share one limit
    let reason = "";
    const code = await run(process.execPath, [script("patcher/src/secure.js"), "--dir", dir, "--app", ".", "--repo", repo, "--pr"], {
      cwd: work, timeout: left(BUDGET),
      env: { ...env, ...keys, VG_PROGRESS: "1", VG_DEADLINE: String(started + 190000), VIBEGUARD_DATA: data, VIBEGUARD_HOME: home, VIBEGUARD_ACCOUNT_TOKEN: jwt, GITHUB_TOKEN: token },
      onLine: (line) => {
        if (/^(PROGRESS|STEP|AI_NOW) /.test(line)) emit({ type: "log", line });
        reason = line.match(/^Stopped: (.+)/)?.[1] || reason;
        const pr = line.match(/^Pull request: (https:\/\/github\.com\/\S+)/);
        if (pr) emit({ type: "pr", url: pr[1] });
      },
    });
    if (code !== 0 && Date.now() - started >= BUDGET - 1000) throw new Problem("This project takes too long to fix on the website. Use the desktop app for it.", 504);
    if (code !== 0) throw new Problem(reason || "The AI could not finish the fix. Please try again.", 502);
    const done = JSON.parse(fs.readFileSync(path.join(data, "fix-result.json"), "utf8"));
    emit({ type: "fix-report", text: fs.readFileSync(path.join(data, "fix-report.md"), "utf8") });
    emit({ type: "fix-result", fixed: done.fixed, limit: done.limit, notes: done.notes || [], left: done.left.map(({ rule, severity, title, file, line }) => ({ rule, severity, title, file, line })), prompts: prompts(done.left, done.stack) });
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/** "Fix my app" on the sample app: the tested fixes, with the safety tests run before and after. */
export async function fixSample({ emit }) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "vg-"));
  try {
    const env = toolbox(work);
    const data = path.join(work, "data"), target = path.join(work, "demo-app");
    fs.cpSync(script("demo-app"), target, { recursive: true });
    emit({ type: "log", line: "STEP Fixing a safe copy of the sample app" });
    await run(process.execPath, [auditor, "--out", path.join(data, "findings.json"), "--target", target], { env, cwd: work, timeout: 100000 });
    await run(process.execPath, [script("patcher/src/index.js"), "--target", target, "--data", data], {
      env, cwd: work, timeout: 200000,
      onLine: (line) => {
        let m = line.match(/^\s+((?:SEC|SMOKE): .+?)\s{2,}(PASS|FAIL|-)\s+(PASS|FAIL|-)\s*$/);
        if (m) emit({ type: "test", name: m[1], before: m[2], after: m[3] });
        m = line.match(/GATE: (PASSED|BLOCKED)/);
        if (m) emit({ type: "gate-result", passed: m[1] === "PASSED" });
      },
    });
    const report = path.join(data, "patch-report.json");
    if (!fs.existsSync(report)) throw new Problem("The fix did not finish. Please try again.", 500);
    const patched = JSON.parse(fs.readFileSync(report, "utf8"));
    const still = new Set(patched.remaining);
    const left = JSON.parse(fs.readFileSync(path.join(data, "findings.json"), "utf8")).findings.filter((f) => still.has(`${f.rule}|${f.file}|${f.title}`));
    emit({ type: "patch-report", report: patched, patches: [], prompts: prompts(left, []) });
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
