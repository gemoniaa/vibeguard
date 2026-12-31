import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { projectProblems } from "./static-check.js";

// The app's own code runs here, so it gets no tokens, keys or CI variables.
const safeEnv = () => Object.fromEntries(Object.entries(process.env)
  .filter(([k]) => !/^(GITHUB_|ACTIONS_|RUNNER_|INPUT_)|TOKEN|SECRET|KEY|PASSWORD/i.test(k)));

// Many apps refuse to build without settings. Give them harmless stand-ins for the names in .env.example.
export function placeholders(dir) {
  const file = path.join(dir, ".env.example");
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries([...fs.readFileSync(file, "utf8").matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*=/gm)]
    .map(([, name]) => [name, /URL|URI|HOST|ENDPOINT/.test(name) ? "https://placeholder.invalid" : "placeholder-value"]));
}

/** Pages and scripts without a build step: the fix must not bring a code error that was not there. */
function staticCheck(dir, base, log) {
  const before = projectProblems(base), after = projectProblems(dir);
  if (!before || !after) return "none";
  const added = [...after].filter((p) => !before.has(p));
  for (const p of added) log(`New problem: ${p}`);
  return added.length ? "fail" : "pass";
}

/**
 * Installs, builds and tests an app. Returns "pass", "fail" or "none" (nothing to run).
 * An app without a build step is compared with `base`, the same app before the fix.
 */
export function buildCheck(dir, log = console.log, base = "") {
  const has = (f) => fs.existsSync(path.join(dir, f));
  const steps = [];
  if (has("package.json")) {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    if (Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length) steps.push(has("package-lock.json") ? "npm ci" : "npm install");
    if (pkg.scripts?.build) steps.push("npm run build");
    if (pkg.scripts?.test && !/no test specified/.test(pkg.scripts.test)) steps.push("npm test");
  } else if (has("requirements.txt")) {
    steps.push("python -m pip install -q -r requirements.txt", "python -m compileall -q .");
  }
  if (!steps.some((s) => /build|test|compileall/.test(s))) return base ? staticCheck(dir, base, log) : "none";
  for (const cmd of steps) {
    log(`> ${cmd}`);
    const r = spawnSync(cmd, { cwd: dir, shell: true, stdio: "inherit", env: { ...safeEnv(), ...placeholders(dir) }, timeout: 600000 });
    if (r.status !== 0) return "fail";
  }
  return "pass";
}

/** Plain-English verdict comparing the app before and after the fix. */
export function verdict(before, after) {
  if (after === "pass") return "✅ The app still builds after the fix (and its tests pass, if it has any).";
  if (after === "none") return "⚠️ This app has no build or test step, so the fix could NOT be checked. Try it yourself before merging.";
  if (before === "fail") return "⚠️ The app already failed to build BEFORE the fix (it may need settings that are not available here). The fix is NOT verified.";
  return "❌ The app builds without the fix but FAILS with it. Do not merge this pull request.";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // the GitHub workflows put the two versions in "before" and "after"
  const dir = path.resolve(process.argv[2] || ".");
  const base = dir.replace(/([\\/])after(?=[\\/]|$)/, "$1before");
  const result = buildCheck(dir, console.log, base !== dir || /[\\/]before(?=[\\/]|$)/.test(dir) ? base : "");
  console.log(`Build check: ${result}`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${process.argv[3] || "result"}=${result}\n`);
}
