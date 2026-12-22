import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "../../auditor/src/util.js";
import { applyFixes, installHarness, buildPrFiles, ciWorkflow } from "./fixers.js";
import { copyApp, runTests, runBuild, runAuditor, diffTrees, evaluateGate, parseTapDetails } from "./verify.js";
import { loadAgent } from "../agents/index.js";
import { checkGithub } from "./github.js";
import { buildCloudflareRules, buildChecklist } from "./hardening.js";
import { previewCloudflare, applyPlan } from "./cloudflare.js";
import { buildPrBody, openPullRequest } from "./pr.js";

const patcherRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(patcherRoot, "..");
loadEnv(path.join(repoRoot, ".env"));

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : d; };
const flag = (n) => process.argv.includes(`--${n}`);

const target = path.resolve(arg("target", "../demo-app"));
const dataDir = path.resolve(arg("data", "../data"));
const agentName = arg("agent", flag("ai") ? "gemini" : null);
const useAi = !!agentName;
// real `next build` check: on by default in AI mode (--no-build to skip), opt-in for templates (--build)
const wantBuild = useAi ? !flag("no-build") : flag("build");
const MAX_TURNS = Math.min(3, Math.max(1, Number(arg("turns", "3")) || 3));
const auditorIndex = path.join(repoRoot, "auditor/src/index.js");
const work = path.join(dataDir, "work");
const patchesDir = path.join(dataDir, "patches");

const log = (m = "") => console.log(m);
const countFail = (r) => Object.values(r).filter((v) => !v).length;

// ---------- 0. inputs ----------
const findingsFile = path.join(dataDir, "findings.json");
if (!fs.existsSync(findingsFile)) {
  console.error("data/findings.json not found. Run the auditor first:  cd auditor ; npm run audit");
  process.exit(1);
}
const findings = JSON.parse(fs.readFileSync(findingsFile, "utf8")).findings.filter((f) => !/^(url:|dns:)/.test(f.file));
log(`\nVibeGuard patcher: ${findings.length} code findings loaded from data/findings.json`);
log(`Mode: ${useAi ? `agentic loop with ${agentName} (max ${MAX_TURNS} turns, then verified templates)` : "verified templates (offline, no API key needed)"}${wantBuild ? " + next build check" : ""}`);

let agent = null;
if (useAi) {
  try { agent = await loadAgent(agentName); } catch (e) { console.error(e.message); process.exit(1); }
  const st = await agent.status();
  if (!st.ok) {
    console.error(`Agent "${agentName}" is not ready: ${st.message}\nCheck all agents with:  npm --prefix patcher run agent:status   (or run without --ai)`);
    process.exit(1);
  }
}

// Fail fast: check GitHub BEFORE the long patch run, so a bad token does not waste minutes.
// (the built-in Actions token cannot call /user, so the check is for your own token only)
if (flag("open-pr") && !process.env.GITHUB_ACTIONS && process.env.GITHUB_OWNER && process.env.GITHUB_REPO) {
  const gh = await checkGithub({ token: process.env.GITHUB_TOKEN, repo: `${process.env.GITHUB_OWNER}/${process.env.GITHUB_REPO}` });
  if (!gh.ok) { console.error(`GitHub check failed: ${gh.message}\nTest it with:  npm run github:check`); process.exit(1); }
  log(`GitHub: connected to ${gh.repo} as ${gh.user}`);
}

// ---------- 1. baseline ----------
const originalDir = path.join(work, "original");
const patchedDir = path.join(work, "patched");
fs.mkdirSync(dataDir, { recursive: true });
copyApp(target, originalDir);
installHarness(originalDir);
log("\n[1/5] Auditing original code and running regression tests (baseline)...");
const before = runAuditor(auditorIndex, originalDir, path.join(dataDir, "before.json"));
const baseline = runTests(originalDir, patcherRoot);
log(`      audit: ${before.summary.total} findings | tests: ${countFail(baseline.results)} failing, ${Object.keys(baseline.results).length - countFail(baseline.results)} passing`);

// ---------- 2. patch + verify (agentic loop) ----------
// Provider seam: any agent from patcher/agents/ plugs in here (output is validated by the adapter).
const generate = (a) => agent.generate(a);
const aiCache = new Map();
const turnLog = [];
let ctx, after, afterTests, build = null, baselineBuild, feedback = "", reprompt = null, passed = false, aiFatal = null;

/** One turn: patch a fresh copy, run next build + regression tests. */
async function attempt(mode) {
  copyApp(target, patchedDir, { keepNodeModules: true });
  ctx = { dir: patchedDir, findings, mode, generate, aiCache, feedback, reprompt, aiFiles: new Set() };
  await applyFixes(ctx);
  installHarness(patchedDir);

  build = null;
  if (wantBuild) {
    build = runBuild(patchedDir);
    if (!build.ok && build.step === "install") {
      build = { ok: true, ignored: true, note: "dependencies could not be installed, build check skipped" };
    } else if (!build.ok) {
      baselineBuild ??= runBuild(originalDir); // does the ORIGINAL code build with these dummy env vars?
      if (!baselineBuild.ok) build = { ok: true, ignored: true, note: "build also fails on your original code, build result ignored" };
    }
  }
  afterTests = runTests(patchedDir, patcherRoot);
  const failing = Object.entries(afterTests.results).filter(([, ok]) => !ok).map(([n]) => n);
  const ok = !failing.length && Object.keys(afterTests.results).length > 0 && (!build || build.ok);
  return { ok, failing };
}

function buildFeedback(failing) {
  const parts = [];
  if (build && !build.ok) parts.push(`next build FAILED:\n${build.log}`);
  const details = parseTapDetails(afterTests.log);
  for (const n of failing) parts.push(`TEST FAILED: ${n}\n${details[n] || "(no details)"}`);
  if (!failing.length && !Object.keys(afterTests.results).length) parts.push(`Test suite crashed:\n${afterTests.log.slice(-1500)}`);
  return parts.join("\n\n").slice(0, 6000);
}

/** Which AI-written files do the errors point at? (null = unknown, redo all) */
function implicatedFiles(failing) {
  const files = [...aiCache.keys()];
  if (build && !build.ok) return null; // build errors can span files: let the AI revisit all of them
  const set = new Set();
  const map = [[/role|mass assignment|update their own name/i, /api\/profile/], [/invoice|IDOR/i, /invoices/], [/quantity|price|checkout|order/i, /checkout/], [/unauthenticated/i, /profile|checkout/]];
  for (const n of failing) for (const [re, fre] of map) if (re.test(n)) for (const rel of files) if (fre.test(rel)) set.add(rel);
  return set.size ? set : null;
}

const describeBuild = () => (!build ? "not run" : build.ignored ? "skipped" : build.ok ? "pass" : "FAIL");

log("\n[2/5] Generating patches...");
if (useAi) {
  for (let t = 1; t <= MAX_TURNS && !passed; t++) {
    log(`      Turn ${t}/${MAX_TURNS} (${agent.label})`);
    let res;
    try {
      res = await attempt("ai");
    } catch (e) {
      if (!e.fatal) throw e;
      aiFatal = e;
      log(`        Agent stopped: ${e.message}`);
      break;
    }
    ctx.notes.forEach((n) => log(`        - ${n}`));
    if (build?.note) log(`        note: ${build.note}`);
    log(`        build: ${describeBuild()}   tests failing: ${res.failing.length}`);
    turnLog.push({ turn: t, mode: "ai", build: describeBuild(), testsFailing: res.failing, aiFiles: [...ctx.aiFiles] });
    if (res.ok) { passed = true; break; }
    feedback = buildFeedback(res.failing);
    reprompt = implicatedFiles(res.failing);
    if (t < MAX_TURNS) log("        sending the exact errors back to the agent...");
  }
}
if (!passed) {
  if (useAi) log("      Falling back to verified templates...");
  feedback = ""; reprompt = null;
  const res = await attempt("template");
  ctx.notes.forEach((n) => log(`        - ${n}`));
  if (build?.note) log(`        note: ${build.note}`);
  if (wantBuild) log(`        build: ${describeBuild()}   tests failing: ${res.failing.length}`);
  turnLog.push({ turn: turnLog.length + 1, mode: useAi ? "template-fallback" : "template", build: describeBuild(), testsFailing: res.failing, aiFiles: [] });
  passed = res.ok;
}
const finalMode = !useAi ? "template" : ctx.mode === "ai" ? "ai" : "template-fallback";
const aiTurns = turnLog.filter((x) => x.mode === "ai").length;
if (useAi) {
  ctx.notes.unshift(
    finalMode === "ai" ? `Agent: ${agent.label} wrote ${ctx.aiFiles.size} file(s) and passed build + tests in ${aiTurns} turn(s)`
    : aiFatal ? `Agent: ${agentName} was unavailable (${aiFatal.message.slice(0, 80)}), so verified templates were used`
    : `Agent: ${agentName} did not pass verification in ${aiTurns} turn(s), so verified templates were used`);
}

// ---------- 3. gate ----------
log("\n[3/5] Re-auditing patched code and checking the verification gate...");
after = runAuditor(auditorIndex, patchedDir, path.join(dataDir, "after.json"));
const gate = evaluateGate({ afterTests: afterTests.results, afterAudit: after, build });
const allNames = Object.keys({ ...baseline.results, ...afterTests.results });
log("");
log("      Test".padEnd(70) + "BEFORE   AFTER");
for (const n of allNames) {
  const b = baseline.results[n], a = afterTests.results[n];
  log(`      ${n.padEnd(64)}${b === undefined ? "-" : b ? "PASS" : "FAIL"}     ${a === undefined ? "-" : a ? "PASS" : "FAIL"}`);
}
log(`\n      Findings: ${before.summary.total} -> ${after.summary.total}   (CRITICAL ${before.summary.CRITICAL}->${after.summary.CRITICAL}, HIGH ${before.summary.HIGH}->${after.summary.HIGH}, MEDIUM ${before.summary.MEDIUM}->${after.summary.MEDIUM})`);
log(`      GATE: ${gate.passed ? "PASSED" : "BLOCKED"}`);
gate.reasons.forEach((r) => log(`        - ${r}`));

// ---------- 4. edge + docs ----------
log("\n[4/5] Writing Cloudflare rules, CI workflow and checklist...");
fs.mkdirSync(patchesDir, { recursive: true });
const cf = buildCloudflareRules();
fs.writeFileSync(path.join(patchesDir, "cloudflare-rate-limit.json"), JSON.stringify(cf.rateLimit, null, 2));
fs.writeFileSync(path.join(patchesDir, "cloudflare-waf-custom.json"), JSON.stringify(cf.custom, null, 2));
fs.writeFileSync(path.join(patchesDir, "cloudflare.tf"), cf.terraform);
fs.writeFileSync(path.join(patchesDir, "HARDENING_CHECKLIST.md"), buildChecklist({ tables: ctx.rlsTables, renamedVars: ctx.renamedVars }));

const appDir = process.env.APP_DIR_IN_REPO || "demo-app";
const workflow = ciWorkflow(appDir);
fs.mkdirSync(path.join(patchedDir, ".github/workflows"), { recursive: true });
fs.writeFileSync(path.join(patchedDir, ".github/workflows/vibeguard-ci.yml"), workflow);

const changes = diffTrees(originalDir, patchedDir)
  .filter((c) => !c.path.startsWith(".github/") && !c.path.startsWith("vibeguard-tests/node_modules"));
const prFiles = buildPrFiles({ changes, appDir, workflow: !flag("no-workflow-file") });
const prBody = buildPrBody({
  before, after, testsBefore: baseline.results, testsAfter: afterTests.results,
  workflow: !flag("no-workflow-file"),
  notes: ctx.notes, renamedVars: ctx.renamedVars, rlsTables: ctx.rlsTables,
});
fs.writeFileSync(path.join(dataDir, "pr-preview.md"), prBody);
fs.writeFileSync(path.join(dataDir, "patch-report.json"), JSON.stringify({
  generated_at: new Date().toISOString(), mode: ctx.mode, gate,
  agent: { enabled: useAi, name: useAi ? agentName : null, model: useAi ? agent.label : null, final: finalMode, turns: turnLog, build: build ? { ran: true, ok: build.ok, ignored: !!build.ignored } : { ran: false } },
  summary: { before: before.summary, after: after.summary },
  tests: { before: baseline.results, after: afterTests.results },
  remaining: after.findings.map((f) => `${f.rule}|${f.file}|${f.title}`),
  changes, pr: null,
}, null, 2));
log(`      ${changes.length} files changed or added (see data/work/patched)`);

// ---------- 5. optional actions ----------
log("\n[5/5] Optional actions");
if (flag("apply-cloudflare")) {
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ZONE_ID: zoneId } = process.env;
  if (!token || !zoneId) log("      Cloudflare: set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID in .env");
  else {
    try {
      const plan = await previewCloudflare({ token, zoneId });
      (await applyPlan({ token, zoneId, plan })).forEach((l) => log(`      Cloudflare ${l}`));
    } catch (e) { log(`      Cloudflare failed: ${e.message}`); process.exitCode = 1; }
  }
} else log("      Cloudflare: skipped (add --apply-cloudflare to push rules)");

if (flag("open-pr")) {
  const { GITHUB_TOKEN: token, GITHUB_OWNER: owner, GITHUB_REPO: repo } = process.env;
  if (!gate.passed) log("      PR: BLOCKED because the verification gate did not pass");
  else if (!token || token.startsWith("your-") || !owner || !repo) log("      PR: set GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO in .env");
  else {
    const { Octokit } = await import("@octokit/rest");
    try {
      const pr = await openPullRequest({
        octokit: new Octokit({ auth: token, ...(process.env.GITHUB_API_URL ? { baseUrl: process.env.GITHUB_API_URL } : {}) }), owner, repo, files: prFiles,
        title: "VibeGuard: security auto-patch (verified)", body: prBody,
      });
      log(`      PR opened: ${pr.url}`);
      const rp = path.join(dataDir, "patch-report.json");
      const rep = JSON.parse(fs.readFileSync(rp, "utf8")); rep.pr = pr; fs.writeFileSync(rp, JSON.stringify(rep, null, 2));
    } catch (e) {
      const hint = e.status === 403 || e.status === 404 ? "\n      Your token needs Contents, Pull requests AND Workflows: Read and write for this repo." : "";
      log(`      PR failed: ${e.message}${hint}`);
      process.exitCode = 1;
    }
  }
} else log("      PR: not opened (add --open-pr). Preview saved to data/pr-preview.md");

log("\nDone. Patched copy: data/work/patched   (your original demo-app is untouched)\n");
process.exit(gate.passed && !process.exitCode ? 0 : 1);
