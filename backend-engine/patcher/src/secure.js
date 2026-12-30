// Repo link -> scan -> AI fix -> pull request. Also used by Auto-Guard in GitHub Actions.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadEnv, walk, rel } from "../../auditor/src/util.js";
import { fixProject, toMarkdown, aiConfig } from "./fix-any.js";
import { localStatus } from "./local-ai.js";
import { openPullRequest } from "./pr.js";
import { checkDomainDns } from "../../auditor/src/passive/dns.js";
import { checkLiveHeaders } from "../../auditor/src/passive/headers.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** Files the fixer changed or added, ready for a commit. Workflow files are never written. */
export function changedFiles(src, out, appDir = ".") {
  const files = [];
  for (const file of walk(out)) {
    const name = rel(out, file);
    if (name.startsWith(".github/")) continue;
    const content = fs.readFileSync(file);
    const old = path.join(src, name);
    if (fs.existsSync(old) && fs.readFileSync(old).equals(content)) continue;
    files.push({ path: appDir === "." ? name : `${appDir}/${name}`, content: content.toString("utf8") });
  }
  return files;
}

/** Read-only checks of the live site: one web request and DNS lookups. */
export async function liveChecks({ url, domain, headers = checkLiveHeaders, dns = checkDomainDns }) {
  const findings = [], notes = [];
  const attempt = async (label, job) => {
    try { findings.push(...await job()); notes.push(`${label} checked.`); }
    catch (e) { notes.push(`${label} NOT checked: ${e.code || e.message}`); }
  };
  if (url) await attempt(`Live link ${url}`, () => headers(url));
  if (domain) await attempt(`Domain ${domain}`, async () => (await dns(domain)).findings);
  return { findings, notes };
}

export const NO_WRITE = "Your GitHub key can read this project but cannot change it. Press Check another app, then Sign out, then Sign in with GitHub.";
export const friendly = (e) => (/not accessible by (personal access token|integration)/i.test(e.message) ? new Error(NO_WRITE) : e);

/** Asked before the AI starts: storing one tiny unused file shows whether the key may change the project. */
export async function assertCanWrite(octokit, owner, repo) {
  try { await octokit.git?.createBlob?.({ owner, repo, content: "vibeguard", encoding: "utf-8" }); } catch (e) { throw friendly(e); }
}

// Progress lines for the desktop app; silent on the command line.
const step = (percent, text) => process.env.VG_PROGRESS && console.log(`PROGRESS ${percent}|${text}`);

export async function securePr({ src, appDir = ".", owner, repo, config, octokit, fetchImpl, log, deps, url, domain }) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "vg-fix-"));
  try {
    if (octokit) await assertCanWrite(octokit, owner, repo);
    const target = path.join(src, appDir);
    const result = await fixProject({ target, out: path.join(work, "out"), config, fetchImpl, log, deps });
    const files = changedFiles(target, result.out, appDir);
    // The live site cannot be changed from here, so these are listed for the owner.
    const live = await liveChecks({ url, domain });
    result.left.push(...live.findings);
    result.notes.push(...live.notes);
    let pr = null;
    if (octokit && files.length) {
      step(94, "Sending the fix to GitHub");
      pr = await openPullRequest({ octokit, owner, repo, files, title: "VibeGuard: security fixes (needs testing)", body: toMarkdown(result).slice(0, 60000) })
        .catch((e) => { throw friendly(e); });
    }
    return { result, files, pr };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/** The token goes through git's environment config, so it is never in the command line or the URL. */
function clone(repo, token, dest) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
  if (token) Object.assign(env, { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}` });
  const r = spawnSync("git", ["clone", "--quiet", `https://github.com/${repo}.git`, dest], { env, encoding: "utf8" });
  if (r.status !== 0) throw new Error("Could not download the repo. Check the name and your GITHUB_TOKEN.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  loadEnv(path.join(repoRoot, ".env"));
  const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : null; };
  const openPr = process.argv.includes("--pr");
  const token = process.env.GITHUB_TOKEN;
  // Accept "owner/name" or a pasted GitHub link.
  const repoName = (arg("repo") || process.env.GITHUB_REPOSITORY || "").replace(/^https?:\/\/github\.com\//, "").replace(/(\.git)?\/?$/, "");
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "vg-src-"));
  try {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repoName)) throw new Error('Usage: npm run secure -- --repo owner/name [--url https://your.site] [--domain your.site] [--agent ollama] [--pr]');
    if (openPr && !token) throw new Error("GITHUB_TOKEN is missing in .env (needed for --pr).");
    let src = arg("dir") && path.resolve(arg("dir"));
    if (!src) { src = path.join(temp, "repo"); console.log(`Downloading ${repoName}`); clone(repoName, token, src); }
    const appDir = arg("app") || ".";
    if (appDir.split(/[\\/]/).includes("..") || path.isAbsolute(appDir)) throw new Error("--app must be a folder inside the repo");
    let octokit = null;
    if (openPr) {
      const { Octokit } = await import("@octokit/rest");
      octokit = new Octokit({ auth: token });
    }
    const [owner, repo] = repoName.split("/");
    const config = aiConfig(arg("agent"));
    if (config.provider === "ollama") {
      const local = await localStatus();
      if (!local.ok) throw new Error(local.message);
      config.model = local.model;
      console.log(`Local mode: ${local.model}. Your code is not sent to any AI service.`);
    }
    const { result, files, pr } = await securePr({ src, appDir, owner, repo, config, octokit, log: console.log, deps: true, url: arg("url"), domain: arg("domain") });
    const report = path.join(process.env.VIBEGUARD_DATA || path.join(repoRoot, "data"), "fix-report.md");
    fs.mkdirSync(path.dirname(report), { recursive: true });
    fs.writeFileSync(report, toMarkdown(result));
    const describeFinding = ({ id, rule, severity, title, file, line }) => ({ id, rule, severity, title, file, line });
    fs.writeFileSync(path.join(process.env.VIBEGUARD_DATA || path.join(repoRoot, "data"), "fix-result.json"), JSON.stringify({
      fixed: result.fixed.length,
      fixedFindings: result.fixed.map(describeFinding),
      left: result.left,
      stack: result.stack.detected,
    }));
    console.log(`\nFixed (needs testing): ${result.fixed.length}\nStill needs you: ${result.left.length}\nFiles changed: ${files.length}`);
    for (const n of result.notes) console.log(`NOTE: ${n}`);
    console.log(pr ? `Pull request: ${pr.url}` : openPr ? "No safe changes, so no pull request." : "Preview only. Add --pr to open a pull request.");
    console.log(`Report: ${report}`);
    // Tells the CI build check which branch to test.
    if (pr && process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `branch=${pr.branch}\n`);
  } catch (e) {
    console.error(`Stopped: ${e.message}`);
    process.exitCode = 1;
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
