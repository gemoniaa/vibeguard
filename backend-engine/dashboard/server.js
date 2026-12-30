// VibeGuard dashboard server. No dependencies. Listens on 127.0.0.1 only.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { loadEnv, walk } from "../auditor/src/util.js";
import { checkGithub } from "../patcher/src/github.js";
import { readSpecs, recommend, MODELS } from "../patcher/src/hardware.js";
import { localStatus, pullModel } from "../patcher/src/local-ai.js";
import * as github from "../patcher/src/github-auth.js";
import * as protect from "../patcher/src/protect.js";
import * as account from "../patcher/src/account.js";
import { CONFIG_NAMES, KEY_NAMES, clearKeys, deleteKey, hasKey, loadKeys, saveKey } from "../patcher/src/keys.js";
import { lastBackup, undoFolder } from "../patcher/src/folder-fix.js";
import { addScan, readHistory, summaries, reportHtml } from "./history.js";
import { installOllama, ollamaInstalled, removeInstaller } from "../patcher/src/ollama-setup.js";
import { ASSISTANTS, buildPrompt, buildBatchPrompt, mark, verify } from "../patcher/src/fixmate.js";
import { previewCloudflare, applyPlan, removeVibeguard, describePlan } from "../patcher/src/cloudflare.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
loadEnv(path.join(repoRoot, ".env"));
process.env.VG_PROGRESS = "1"; // the engine reports its steps to the progress bar
const session = await github.createSession(); // the GitHub sign-in, kept until Sign out
await loadKeys(); // AI keys saved in the app

const PORT = Number(process.env.DASHBOARD_PORT || 4173);
const HOST = "127.0.0.1";
// the installed app keeps its results in the user's own folder, so an update does not erase them
const dataDir = process.env.VIBEGUARD_DATA || path.join(repoRoot, "data");
fs.mkdirSync(dataDir, { recursive: true });
const patchesDir = path.join(dataDir, "patches");
// each account has its own past checks
const historyFile = () => path.join(dataDir, account.currentId() ? `history-${account.currentId()}.json` : "history.json");

let fromLogin = "", codeOnly = false; // a GitHub that just came back from a one-click sign-in
let syncing = null, held = null; // held: a GitHub waiting for the person to say "move it here"
/** Never blocks the app: without internet the computer keeps what it has. */
function syncGithub() {
  syncing ??= (async () => {
    const saved = await github.loadLogin();
    // "stay signed in" off means the key is only in memory: it is not sent anywhere
    if (!saved?.token && process.env.GITHUB_TOKEN) return;
    const result = await account.syncGithub({ local: saved?.token || "", session });
    if (result?.conflict) held = { token: saved.token, name: saved.user, id: account.currentId() };
  })().catch(() => console.log("GitHub could not be matched with your account just now.")).finally(() => (syncing = null));
  return syncing;
}

/** A different account must never get the last one's GitHub sign-in, AI keys or results. */
/** After a one-click connect: use that GitHub here, then let the usual sync save it to the account. */
async function useGithubFromLogin() {
  if (!fromLogin) return;
  const token = fromLogin;
  fromLogin = "";
  const me = separate(await account.status());
  if (!me.signedIn) return;
  await session.adopt(token, await github.whoAmI(token).catch(() => "your account"));
  await syncGithub();
}
function separate(me) {
  if (!me.signedIn || !me.id) return me;
  const { changed, other } = account.claim(me.id);
  if (!changed) return me;
  session.logout();
  if (other) {
    clearKeys();
    for (const f of ["findings.json", "last-project.json", "fixmate.json"]) fs.rmSync(path.join(dataDir, f), { force: true });
  }
  return { ...me, switched: true };
}
const resultFile = path.join(dataDir, "fix-result.json");
let lastLeft = { findings: [], stack: [] }; // what the last fix could not do
const pub = path.join(here, "public");
const auditorIndex = path.join(repoRoot, "auditor/src/index.js");
const patcherDir = path.join(repoRoot, "patcher");
// Projects are downloaded to the temp folder: inside OneDrive, Windows often refuses to delete old copies.
const cloneRoot = path.join(os.tmpdir(), "vibeguard");
let cloneDir = path.join(cloneRoot, "none");

const CATEGORIES = [
  { id: "access-control-secrets", label: "Access Control & Secrets" },
  { id: "injection", label: "Injection & XSS" },
  { id: "dependencies", label: "Old or Unsafe Packages" },
  { id: "error-handling", label: "Errors & Logging" },
  { id: "payment-logic", label: "Payment Logic" },
  { id: "rate-limit-ddos", label: "Rate Limit / DDoS" },
  { id: "anti-phishing-hygiene", label: "Anti-Phishing / DNS Hygiene" },
];
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml" };
const RE_REPO = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const RE_DOMAIN = /^(?=.{1,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,}$/;

let busy = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };

function secure(res) {
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
}
/** What the browser shows after Google or GitHub. Fixed text only, nothing from the address. */
function signInPage(ok) {
  const [color, mark, title, text] = ok
    ? ["#34e29b", "&#10003;", "You are signed in", "Close this tab and go back to VibeGuard."]
    : ["#ff8f8f", "!", "Sign-in did not finish", "Go back to VibeGuard and press the sign-in button again."];
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VibeGuard</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#08231c;color:#f2fbf7;font:18px/1.5 system-ui,"Segoe UI",sans-serif;text-align:center}
main{background:#0c352c;border-radius:20px;padding:48px 40px;margin:24px;max-width:420px}
i{display:grid;place-items:center;width:72px;height:72px;margin:0 auto 20px;border-radius:50%;background:${color};color:#08231c;font:700 38px/1 system-ui;font-style:normal}
h1{font-size:28px;margin:0 0 8px}p{margin:0;opacity:.85}small{display:block;margin-top:28px;color:#34e29b;font-weight:700;letter-spacing:.04em}</style>
<main><i aria-hidden="true">${mark}</i><h1>${title}</h1><p>${text}</p><small>VibeGuard</small></main></html>`;
}

function sendJson(res, code, obj) {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = "";
    req.on("data", (c) => { b += c; if (b.length > 10000) { reject(new Error("Body too large")); req.destroy(); } });
    req.on("end", () => { try { resolve(b ? JSON.parse(b) : {}); } catch { reject(new Error("Invalid JSON")); } });
  });
}

// ---------- input validation ----------
function cleanInput(raw) {
  const o = { mode: "demo", repo: "", appDir: ".", domain: "", url: "", folder: "", ai: false, openPr: false, agent: "gemini", model: "" };
  const mode = String(raw.mode || "demo");
  if (!["demo", "repo", "folder", "passive"].includes(mode)) throw new Error("Invalid mode");
  o.mode = mode;
  if (mode === "folder") {
    o.folder = String(raw.folder || "");
    if (!path.isAbsolute(o.folder)) throw new Error("Choose a folder first");
    o.folder = path.resolve(o.folder);
    // a whole drive or the whole user folder is not a project
    if (o.folder === path.parse(o.folder).root || o.folder === os.homedir()) throw new Error("Choose your project folder, not a whole drive or user folder");
  }
  if (raw.repo) {
    o.repo = String(raw.repo).trim();
    if (!RE_REPO.test(o.repo)) throw new Error("Repository must look like owner/repo");
  }
  if (raw.appDir) {
    const d = String(raw.appDir).trim().replace(/\\/g, "/").replace(/^\.?\//, "") || ".";
    if (d.split("/").includes("..") || path.isAbsolute(d) || !/^[\w./@-]+$/.test(d)) throw new Error("Invalid app folder");
    o.appDir = d;
  }
  if (raw.domain) {
    o.domain = String(raw.domain).trim().toLowerCase();
    if (!RE_DOMAIN.test(o.domain)) throw new Error("Domain must look like example.com");
  }
  if (raw.url) {
    let u;
    try { u = new URL(String(raw.url).trim()); } catch { throw new Error("Invalid URL"); }
    if (!["http:", "https:"].includes(u.protocol)) throw new Error("URL must start with http:// or https://");
    o.url = u.href;
  }
  o.ai = raw.ai === true;
  if (raw.agent === "ollama") o.agent = "ollama";
  if (o.agent === "ollama" && /^[\w.:/-]{1,100}$/.test(raw.model || "")) o.model = raw.model;
  o.openPr = raw.openPr === true;
  if (mode === "repo" && !o.repo) throw new Error("Enter a repository (owner/repo)");
  if (mode === "passive" && !o.domain && !o.url) throw new Error("Enter a domain or URL");
  return o;
}

// ---------- process helper ----------
let child = null;
function run(cmd, args, { cwd, env, onLine } = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, shell: false });
    child = p;
    let out = "";
    let buf = "";
    const feed = (d) => {
      out += d;
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) > -1) { onLine?.(buf.slice(0, i).replace(/\r$/, "")); buf = buf.slice(i + 1); }
    };
    p.stdout.on("data", (d) => feed(d.toString()));
    p.stderr.on("data", (d) => feed(d.toString()));
    p.on("error", (e) => resolve({ code: 1, out: String(e.message) }));
    p.on("close", (code) => { if (buf) onLine?.(buf); child = null; resolve({ code, out }); });
  });
}

// ---------- ownership gate ----------
async function resolveTarget(o, emit, { clone }) {
  if (o.mode === "demo") {
    emit({ type: "gate", status: "ok", text: "Demo Mode: bundled demo-app (safe to audit and patch)" });
    return path.join(repoRoot, "demo-app");
  }
  if (o.mode === "passive") {
    emit({ type: "gate", status: "ok", text: "URL-only mode: passive read-only checks (no code audit, no PRs)" });
    return null;
  }
  if (o.mode === "folder") {
    if (!fs.existsSync(o.folder) || !fs.statSync(o.folder).isDirectory()) throw new Error("That folder was not found");
    // "No problems" for a folder without code would be untrue
    if (!walk(o.folder).some((f) => /\.([cm]?[jt]sx?|html|py|php|rb|go|java|cs|sql|vue|svelte|astro)$/i.test(f))) throw new Error("No code files were found in that folder");
    emit({ type: "gate", status: "ok", text: "Reading your folder. Nothing in it is changed." });
    return o.folder;
  }
  const token = process.env.GITHUB_TOKEN;
  if (!token || token.startsWith("your-")) throw new Error("Sign in with GitHub first.");
  let appDir = path.join(cloneDir, o.appDir);
  if (!clone) {
    if (!fs.existsSync(appDir)) throw new Error("Run an audit on this repo first");
    return appDir;
  }
  emit({ type: "gate", status: "running", text: `Checking your access to ${o.repo}...` });
  const r = await fetch(`${(process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "")}/repos/${o.repo}`, {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "vibeguard" },
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`GitHub says no (${r.status}). Check the repo name and token`);
  const info = await r.json();
  if (!info.permissions?.push) throw new Error("Ownership gate: your token needs write (push) access to this repo");
  emit({ type: "gate", status: "ok", text: `Verified: you have write access to ${o.repo}` });
  // a fresh folder every time; an old one that Windows keeps locked cannot block a new check
  try { fs.rmSync(cloneDir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the temp folder is cleaned by Windows */ }
  fs.mkdirSync(cloneRoot, { recursive: true });
  cloneDir = fs.mkdtempSync(path.join(cloneRoot, "repo-"));
  appDir = path.join(cloneDir, o.appDir);
  const header = "AUTHORIZATION: basic " + Buffer.from(`x-access-token:${token}`).toString("base64");
  const c = await run("git", ["clone", `https://github.com/${o.repo}.git`, cloneDir], {
    env: { GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "http.extraheader", GIT_CONFIG_VALUE_0: header },
  });
  if (c.code !== 0) throw new Error("git clone failed. Is Git installed and is the repo reachable?");
  if (!fs.existsSync(appDir)) throw new Error(`Folder "${o.appDir}" not found in the repo`);
  emit({ type: "log", line: `Cloned ${o.repo} (read-only snapshot)` });
  return appDir;
}

// ---------- jobs ----------
async function auditJob(o, emit) {
  const dir = await resolveTarget(o, emit, { clone: true });
  const args = [auditorIndex, "--out", path.join(dataDir, "findings.json")];
  if (dir) args.push("--target", dir); else args.push("--passive-only");
  if (o.mode === "repo" || o.mode === "folder") args.push("--deps"); // package check needs a lock file from a real project
  if (o.domain) args.push("--domain", o.domain);
  if (o.url) args.push("--url", o.url);
  const result = await run(process.execPath, args, { cwd: path.join(repoRoot, "auditor"), onLine: (line) => emit({ type: "log", line }) });
  if (result.code !== 0) throw new Error("The check could not finish. Make sure the project name is right and try again.");
  const project = o.mode === "demo" ? "demo-app" : o.mode === "repo" ? `${o.repo}/${o.appDir}` : o.mode === "folder" ? path.basename(o.folder) : o.url || o.domain;
  fs.writeFileSync(projectFile, JSON.stringify({ project, dir }));
  const report = readJson(path.join(dataDir, "findings.json"));
  const scan = addScan(historyFile(), project.replace(/\/\.$/, ""), report);
  report.scan = { id: scan.id, gone: scan.gone, fresh: scan.fresh };
  const passive = !dir;
  for (const cat of CATEGORIES) {
    const skipped = passive && cat.id !== "anti-phishing-hygiene" && cat.id !== "rate-limit-ddos";
    emit({ type: "category", id: cat.id, status: "running" });
    await sleep(520);
    const list = report.findings.filter((f) => f.category === cat.id);
    emit({ type: "category", id: cat.id, status: skipped ? "skipped" : "done", count: list.length, critical: list.filter((f) => f.severity === "CRITICAL").length });
  }
  report.canUndo = o.mode === "folder" && !!lastBackup(dataDir, o.folder);
  emit({ type: "report", report });
}

async function patchJob(o, emit) {
  if (o.mode === "passive") throw new Error("Patching needs a connected repo or Demo Mode");
  if (o.mode === "folder") return fixFolderJob(o, emit);
  if (!readJson(path.join(dataDir, "findings.json"))) throw new Error("Run an audit first");
  const dir = await resolveTarget(o, emit, { clone: false });
  if (o.mode === "repo") return fixRepoJob(o, emit);
  const args = [path.join(patcherDir, "src/index.js"), "--target", dir, "--data", dataDir];
  if (o.ai) {
    args.push("--ai");
    if (o.agent === "ollama") args.push("--agent", "ollama");
  }
  if (o.openPr) {
    if (o.mode === "demo") emit({ type: "log", line: "Note: set GITHUB_OWNER and GITHUB_REPO in .env to open a PR for the demo" });
    args.push("--open-pr");
  }
  const env = {
    ...(o.mode === "repo" ? { GITHUB_OWNER: o.repo.split("/")[0], GITHUB_REPO: o.repo.split("/")[1], APP_DIR_IN_REPO: o.appDir } : {}),
    ...(o.model ? { OLLAMA_MODEL: o.model } : {}),
  };
  const res = await run(process.execPath, args, {
    cwd: patcherDir, env,
    onLine: (line) => {
      emit({ type: "log", line });
      let m = line.match(/^\s+((?:SEC|SMOKE): .+?)\s{2,}(PASS|FAIL|-)\s+(PASS|FAIL|-)\s*$/);
      if (m) emit({ type: "test", name: m[1], before: m[2], after: m[3] });
      m = line.match(/GATE: (PASSED|BLOCKED)/);
      if (m) emit({ type: "gate-result", passed: m[1] === "PASSED" });
      m = line.match(/PR opened: (https:\/\/github\.com\/\S+)/);
      if (m) emit({ type: "pr", url: m[1] });
    },
  });
  const patched = readJson(path.join(dataDir, "patch-report.json"));
  const still = new Set(patched.remaining);
  lastLeft = { findings: readJson(path.join(dataDir, "findings.json")).findings.filter((f) => still.has(`${f.rule}|${f.file}|${f.title}`)), stack: [] };
  emit({ type: "patch-report", report: patched, patches: listPatches(), exit: res.code });
}

// A folder on this computer: AI fix with a backup first.
async function fixFolderJob(o, emit) {
  const dir = await resolveTarget(o, emit, { clone: false });
  const pass = await account.accessToken();
  if (o.agent !== "ollama" && !pass && !process.env.GITHUB_TOKEN && !KEY_NAMES.some((name) => hasKey(name))) {
    throw new Error("Online AI needs a GitHub sign-in or your own free key (see AI setup). Or choose AI on your computer.");
  }
  let reason = "", done = null;
  const res = await run(process.execPath, [path.join(patcherDir, "src/folder-fix.js"), "--target", dir, "--data", dataDir, "--agent", o.agent], {
    cwd: patcherDir,
    env: { VIBEGUARD_ACCOUNT_TOKEN: pass, ...(o.model ? { OLLAMA_MODEL: o.model } : {}) },
    onLine: (line) => {
      if (line.startsWith("RESULT ")) done = JSON.parse(line.slice(7));
      else emit({ type: "log", line });
      const stopped = line.match(/^Stopped: (.+)/);
      if (stopped) reason = stopped[1];
    },
  });
  if (res.code !== 0 || !done) throw new Error(reason || "The AI could not finish the fix. Please try again.");
  emit({ type: "folder-result", ...done });
}

// Connected repos use the any-stack engine. Demo Mode keeps the verified patcher above.
async function fixRepoJob(o, emit) {
  const report = path.join(dataDir, "fix-report.md");
  fs.rmSync(report, { force: true });
  fs.rmSync(resultFile, { force: true });
  const args = [path.join(patcherDir, "src/secure.js"), "--dir", cloneDir, "--app", o.appDir, "--repo", o.repo, "--agent", o.agent];
  if (o.openPr) args.push("--pr");
  let reason = "";
  const res = await run(process.execPath, args, {
    cwd: patcherDir,
    env: { VIBEGUARD_ACCOUNT_TOKEN: await account.accessToken(), ...(o.model ? { OLLAMA_MODEL: o.model } : {}) },
    onLine: (line) => {
      emit({ type: "log", line });
      const stopped = line.match(/^Stopped: (.+)/);
      if (stopped) reason = stopped[1];
      const pr = line.match(/^Pull request: (https:\/\/github\.com\/\S+)/);
      if (pr) emit({ type: "pr", url: pr[1] });
    },
  });
  if (res.code !== 0) throw new Error(reason || "The AI could not finish the fix. Please try again.");
  emit({ type: "fix-report", text: fs.readFileSync(report, "utf8") });
  const done = readJson(resultFile);
  lastLeft = { findings: done.left, stack: done.stack };
  emit({ type: "fix-result", fixed: done.fixedFindings, left: done.left.map(({ rule, severity, title, file, line }) => ({ rule, severity, title, file, line })) });
}

function listPatches() {
  try { return fs.readdirSync(patchesDir).filter((f) => /^[\w.-]+$/.test(f)); } catch { return []; }
}

// ---------- FixMate ----------
const marksFile = path.join(dataDir, "fixmate.json");
const projectFile = path.join(dataDir, "last-project.json");

function fixmate(body) {
  const report = readJson(path.join(dataDir, "findings.json"));
  const last = readJson(projectFile);
  const assistants = Object.entries(ASSISTANTS).map(([id, [label]]) => ({ id, label }));
  if (!report || !last) {
    if (body.action === "status") return { assistants, marks: [] };
    throw new Error("Run an audit first");
  }
  const marks = readJson(marksFile) || [];
  const finding = report.findings.find((f) => f.id === body.id);
  if (body.action === "prompt" || body.action === "mark") {
    if (!finding) throw new Error("That issue is no longer in the latest scan");
    const record = mark(finding, report, last.project);
    const old = marks.find((m) => m.project === record.project && m.key === record.key);
    if (body.action === "mark") {
      fs.writeFileSync(marksFile, JSON.stringify([...marks.filter((m) => m !== old), record], null, 2));
      return { ok: true };
    }
    const assistant = Object.hasOwn(ASSISTANTS, body.assistant) ? body.assistant : "other";
    const previous = !!old && verify(old, report, last.project) === "unresolved";
    return { prompt: buildPrompt({ finding, root: last.dir, assistant, stack: report.stack?.detected, previous }), previous };
  }
  return {
    assistants,
    marks: marks.filter((m) => m.project === last.project).map((m) => ({ key: m.key, title: m.title, file: m.file, status: verify(m, report, last.project) })),
  };
}

// ---------- http ----------
const server = http.createServer(async (req, res) => {
  secure(res);
  const host = (req.headers.host || "").toLowerCase();
  if (host !== `127.0.0.1:${PORT}` && host !== `localhost:${PORT}`) { res.writeHead(403); return res.end("Forbidden host"); }
  const url = new URL(req.url, `http://${host}`);
  // VibeGuard account. The browser comes back to /account/callback after Google or GitHub.
  if (url.pathname === "/account/callback" && req.method === "GET") {
    let ok = true;
    try { fromLogin = (await account.finishLogin(url.searchParams.get("code"))).github; } catch { ok = false; }
    // one click is not possible for this person: the next try shows a code instead
    if (/identity|linking/.test(url.searchParams.get("error_code") || "")) codeOnly = true;
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" });
    return res.end(signInPage(ok));
  }
  if (url.pathname.startsWith("/api/account")) {
    try {
      if (req.method === "GET" && url.pathname === "/api/account") {
        const me = separate(await account.status());
        await useGithubFromLogin();
        if (me.signedIn && !me.offline) await syncGithub();
        return sendJson(res, 200, me);
      }
      if (req.method === "GET" && url.pathname === "/api/account/usage") return sendJson(res, 200, await account.usage());
      if (req.method !== "POST" || req.headers["x-vibeguard"] !== "1") return sendJson(res, 403, { error: "Missing header" });
      if (req.headers.origin && req.headers.origin !== `http://${host}`) return sendJson(res, 403, { error: "Bad origin" });
      const body = (await readBody(req)) || {};
      if (url.pathname === "/api/account/login") return sendJson(res, 200, { url: account.loginUrl(body.provider, `http://${host}/account/callback`) });
      if (url.pathname === "/api/account/check") return sendJson(res, 200, await account.checkUsername(body.username));
      if (url.pathname === "/api/account/username") await account.setUsername(body.username);
      else if (url.pathname === "/api/account/logout") account.logout();
      else if (url.pathname === "/api/account/delete") {
        const past = historyFile();
        if (account.currentId()) await account.deleteAccount();
        else account.logout();
        session.logout();
        clearKeys();
        for (const f of [past, ...["findings.json", "last-project.json", "fixmate.json", "fix-result.json", "patch-report.json", "fix-report.md"].map((n) => path.join(dataDir, n))]) fs.rmSync(f, { force: true });
        for (const name of ["patches", "backups", "work", "folder-work"]) fs.rmSync(path.join(dataDir, name), { recursive: true, force: true });
        lastLeft = { findings: [], stack: [] };
        return sendJson(res, 200, { signedIn: false, switched: true });
      } else return sendJson(res, 404, { error: "Not found" });
      const me = separate(await account.status());
      if (me.signedIn && !me.offline) await syncGithub();
      return sendJson(res, 200, me);
    } catch (e) { return sendJson(res, 400, { error: e.message, suggestions: e.suggestions }); }
  }

  try {
    if (req.method === "GET" && url.pathname === "/api/state") {
      const t = process.env.GITHUB_TOKEN;
      return sendJson(res, 200, {
        report: readJson(path.join(dataDir, "findings.json")),
        patch: readJson(path.join(dataDir, "patch-report.json")),
        patches: listPatches(),
        categories: CATEGORIES,
        config: { gemini: !!process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.startsWith("your-"), github: !!t && !t.startsWith("your-") },
      });
    }
    if (req.method === "GET" && url.pathname === "/api/local-ai") {
      const [status, specs] = await Promise.all([localStatus(), readSpecs()]);
      return sendJson(res, 200, { ...status, specs, suggestion: recommend(specs), models: MODELS, canInstall: process.platform === "win32", installed: ollamaInstalled() });
    }
    if (req.method === "POST" && url.pathname === "/api/local-ai/pull") {
      if (req.headers["x-vibeguard"] !== "1") return sendJson(res, 403, { error: "Missing header" });
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) return sendJson(res, 403, { error: "Bad origin" });
      const body = (await readBody(req)) || {};
      // only models from our own list can be downloaded
      const model = MODELS.find((m) => m.name === body.model)?.name;
      if (!model) return sendJson(res, 400, { error: "Unknown model" });
      if (busy) return sendJson(res, 409, { error: "A job is already running" });
      busy = true;
      res.writeHead(200, { "content-type": "text/event-stream", connection: "keep-alive" });
      const emit = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
      const abort = new AbortController();
      res.on("close", () => abort.abort());
      try {
        await pullModel(model, (p) => emit({ type: "progress", ...p }), { signal: abort.signal });
        emit({ type: "end", ok: true });
      } catch (e) {
        emit({ type: "error", message: e.message });
      } finally {
        busy = false;
        res.end();
      }
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/local-ai/cancel-install") {
      if (req.headers["x-vibeguard"] !== "1") return sendJson(res, 403, { error: "Missing header" });
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) return sendJson(res, 403, { error: "Bad origin" });
      removeInstaller();
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "POST" && url.pathname === "/api/local-ai/install") {
      if (req.headers["x-vibeguard"] !== "1") return sendJson(res, 403, { error: "Missing header" });
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) return sendJson(res, 403, { error: "Bad origin" });
      if (busy) return sendJson(res, 409, { error: "A job is already running" });
      busy = true;
      res.writeHead(200, { "content-type": "text/event-stream", connection: "keep-alive" });
      const emit = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
      const abort = new AbortController();
      res.on("close", () => abort.abort());
      try {
        await installOllama((p) => emit({ type: "progress", ...p }), { signal: abort.signal });
        emit({ type: "end", ok: true });
      } catch (e) {
        emit({ type: "error", message: e.message });
      } finally {
        busy = false;
        res.end();
      }
      return;
    }
    // only used to say thank you; nothing depends on it
    if (req.method === "GET" && url.pathname === "/api/starred") {
      const token = process.env.GITHUB_TOKEN;
      const starred = !!token && await fetch("https://api.github.com/user/starred/gemoniaa/vibeguard", {
        headers: { authorization: `Bearer ${token}`, "user-agent": "vibeguard" }, signal: AbortSignal.timeout(10000),
      }).then((r) => r.status === 204, () => false);
      return sendJson(res, 200, { starred });
    }
    const guard = ["/api/keys", "/api/protected", "/api/fixes", "/api/accept", "/api/undo", "/api/protect"].includes(url.pathname);
    if (guard) {
      try {
        const keyState = () => Object.fromEntries(CONFIG_NAMES.map((n) => [n, hasKey(n)]));
        const valid = (r) => { if (!/^[\w.-]+\/[\w.-]+$/.test(r || "")) throw new Error("Choose a project first."); return r; };
        if (req.method === "GET" && url.pathname === "/api/keys") return sendJson(res, 200, keyState());
        if (req.method === "GET" && url.pathname === "/api/protected") {
          const octokit = await protect.client(process.env.GITHUB_TOKEN);
          return sendJson(res, 200, await protect.protectedList(octokit, await github.listRepos(process.env.GITHUB_TOKEN)));
        }
        if (req.method === "GET" && url.pathname === "/api/fixes") {
          return sendJson(res, 200, await protect.fixStatus(await protect.client(process.env.GITHUB_TOKEN), valid(url.searchParams.get("repo"))));
        }
        if (req.method !== "POST" || req.headers["x-vibeguard"] !== "1") return sendJson(res, 403, { error: "Missing header" });
        if (req.headers.origin && req.headers.origin !== `http://${host}`) return sendJson(res, 403, { error: "Bad origin" });
        const body = (await readBody(req)) || {};
        if (url.pathname === "/api/keys") {
          const name = String(body.name);
          if (body.value) await saveKey(name, String(body.value));
          else deleteKey(name);
          return sendJson(res, 200, keyState());
        }
        const repo = valid(body.repo), octokit = await protect.client(process.env.GITHUB_TOKEN);
        if (url.pathname === "/api/accept") await protect.acceptFix(octokit, repo, { number: Number(body.number), sha: String(body.sha), untested: body.untested === true });
        if (url.pathname === "/api/undo") await protect.undoFix(octokit, repo, Number(body.number));
        if (url.pathname === "/api/protect") {
          const keys = Object.fromEntries(KEY_NAMES.filter((n) => hasKey(n)).map((n) => [n, process.env[n]]));
          await protect.setProtection(octokit, repo, { on: body.on === true, auto: body.auto === true, keys });
        }
        return sendJson(res, 200, { ok: true });
      } catch (e) { return sendJson(res, 400, { error: e.message }); }
    }
    if (req.method === "POST" && url.pathname === "/api/history/delete") {
      if (req.headers["x-vibeguard"] !== "1" || (req.headers.origin && req.headers.origin !== `http://${host}`)) return sendJson(res, 403, { error: "Untrusted request" });
      fs.rmSync(historyFile(), { force: true });
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "GET" && url.pathname === "/api/history") return sendJson(res, 200, { scans: await account.syncChecks(summaries(readHistory(historyFile()))) });
    if (req.method === "GET" && url.pathname.startsWith("/api/report/")) {
      const scan = readHistory(historyFile()).find((e) => e.id === url.pathname.slice("/api/report/".length));
      if (!scan) return sendJson(res, 404, { error: "Not found" });
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-disposition": `attachment; filename="vibeguard-report-${scan.at.slice(0, 10)}.html"`, "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" });
      return res.end(reportHtml(scan));
    }
    if (req.method === "GET" && url.pathname.startsWith("/api/patches/")) {
      const name = decodeURIComponent(url.pathname.slice("/api/patches/".length));
      if (!listPatches().includes(name)) return sendJson(res, 404, { error: "Not found" });
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      return res.end(fs.readFileSync(path.join(patchesDir, name)));
    }
    if (req.method === "POST" && ["/api/cloudflare/preview", "/api/cloudflare/apply", "/api/cloudflare/remove"].includes(url.pathname)) {
      if (req.headers["x-vibeguard"] !== "1") return sendJson(res, 403, { error: "Missing header" });
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) return sendJson(res, 403, { error: "Bad origin" });
      const cfg = { token: process.env.CLOUDFLARE_API_TOKEN, zoneId: process.env.CLOUDFLARE_ZONE_ID };
      try {
        const body = await readBody(req);
        const plan = await previewCloudflare(cfg);
        if (url.pathname.endsWith("preview")) return sendJson(res, 200, { id: plan.id, lines: describePlan(plan), canApply: plan.phases.some((p) => !p.blocked && p.add.length) });
        if (url.pathname.endsWith("remove")) return sendJson(res, 200, { lines: await removeVibeguard({ ...cfg, plan }) });
        // apply only what the person saw: if anything changed since the preview, stop
        if (body?.id !== plan.id) return sendJson(res, 409, { error: "Rules changed since the preview. Preview again." });
        return sendJson(res, 200, { lines: await applyPlan({ ...cfg, plan }) });
      } catch (e) { return sendJson(res, 400, { error: e.message }); }
    }
    if (req.method === "POST" && url.pathname === "/api/fixmate") {
      if (req.headers["x-vibeguard"] !== "1") return sendJson(res, 403, { error: "Missing header" });
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) return sendJson(res, 403, { error: "Bad origin" });
      try { return sendJson(res, 200, fixmate((await readBody(req)) || {})); }
      catch (e) { return sendJson(res, 400, { error: e.message }); }
    }
    if (req.method === "POST" && url.pathname === "/api/left-prompt") {
      if (req.headers["x-vibeguard"] !== "1") return sendJson(res, 403, { error: "Missing header" });
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) return sendJson(res, 403, { error: "Bad origin" });
      if (!lastLeft.findings.length) return sendJson(res, 400, { error: "There is nothing left to fix." });
      const assistant = String((await readBody(req))?.assistant || "other");
      return sendJson(res, 200, { prompt: buildBatchPrompt({ ...lastLeft, assistant }) });
    }
    if (req.method === "GET" && url.pathname === "/api/github") {
      await useGithubFromLogin();
      let state = await session.status();
      if (state.user && account.currentId() && !account.isSynced(process.env.GITHUB_TOKEN)) { await syncGithub(); state = await session.status(); }
      return sendJson(res, 200, { ...state, canSignIn: !!github.clientId(), conflict: held && held.id === account.currentId() ? held.name : null });
    }
    if (req.method === "POST" && url.pathname.startsWith("/api/github/") && url.pathname !== "/api/github/check") {
      if (req.headers["x-vibeguard"] !== "1") return sendJson(res, 403, { error: "Missing header" });
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) return sendJson(res, 403, { error: "Bad origin" });
      try {
        if (url.pathname === "/api/github/login") {
          const options = (await readBody(req)) || {};
          if (account.currentId() && !codeOnly) {
            try { return sendJson(res, 200, { open: await account.connectUrl(`http://${host}/account/callback`) }); }
            catch { codeOnly = true; }
          }
          return sendJson(res, 200, await session.login(options));
        }
        if (url.pathname === "/api/github/check-now") { await session.check(); return sendJson(res, 200, await session.status()); }
        if (url.pathname === "/api/github/move") {
          if (!held || held.id !== account.currentId()) throw new Error("Connect GitHub again.");
          await account.moveGithub({ ...held, session });
          held = null;
          return sendJson(res, 200, {});
        }
        if (url.pathname === "/api/github/keep") { held = null; return sendJson(res, 200, {}); }
        if (url.pathname === "/api/github/logout") {
          // disconnect for the account first, or it would come back on the next start
          if (account.currentId()) {
            try { await account.vaultDelete(); } catch { throw new Error("Could not disconnect. Check your internet and try again."); }
            account.setSynced("");
          }
          session.logout();
          return sendJson(res, 200, {});
        }
        if (url.pathname === "/api/github/repos") return sendJson(res, 200, { repos: await github.listRepos(process.env.GITHUB_TOKEN) });
        return sendJson(res, 404, { error: "Not found" });
      } catch (e) { return sendJson(res, 400, { error: e.message }); }
    }
    if (req.method === "POST" && url.pathname === "/api/github/check") {
      if (req.headers["x-vibeguard"] !== "1") return sendJson(res, 403, { error: "Missing header" });
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) return sendJson(res, 403, { error: "Bad origin" });
      let repo;
      try { repo = String((await readBody(req))?.repo || "").trim(); } catch { return sendJson(res, 400, { error: "Bad request" }); }
      if (!RE_REPO.test(repo)) return sendJson(res, 400, { error: "Repository must look like owner/repo" });
      return sendJson(res, 200, await checkGithub({ token: process.env.GITHUB_TOKEN, repo }));
    }
    if (req.method === "POST" && (url.pathname === "/api/audit" || url.pathname === "/api/patch" || url.pathname === "/api/undo-folder")) {
      if (req.headers["x-vibeguard"] !== "1") return sendJson(res, 403, { error: "Missing header" });
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) return sendJson(res, 403, { error: "Bad origin" });
      if (busy) return sendJson(res, 409, { error: "A job is already running" });
      let o;
      try { o = cleanInput(await readBody(req)); } catch (e) { return sendJson(res, 400, { error: e.message }); }

      busy = true;
      res.writeHead(200, { "content-type": "text/event-stream", connection: "keep-alive" });
      const emit = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
      res.on("close", () => { child?.kill(); });
      try {
        if (url.pathname === "/api/undo-folder") {
          if (o.mode !== "folder") throw new Error("Choose a folder first");
          emit({ type: "undone", ...undoFolder(dataDir, o.folder) });
        } else await (url.pathname === "/api/audit" ? auditJob : patchJob)(o, emit);
        emit({ type: "end", ok: true });
      } catch (e) {
        emit({ type: "error", message: e.message });
        emit({ type: "end", ok: false });
      } finally {
        busy = false;
        res.end();
      }
      return;
    }
    if (req.method === "GET") {
      const name = url.pathname === "/" ? "index.html" : path.basename(url.pathname);
      const file = path.join(pub, name);
      if (MIME[path.extname(name)] && fs.existsSync(file)) {
        res.writeHead(200, { "content-type": MIME[path.extname(name)] });
        return res.end(fs.readFileSync(file));
      }
    }
    res.writeHead(404); res.end("Not found");
  } catch (e) {
    if (!res.headersSent) sendJson(res, 500, { error: "Server error" }); else res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\nVibeGuard dashboard running:  http://localhost:${PORT}\n(only reachable from this computer; press Ctrl+C to stop)\n`);
});
