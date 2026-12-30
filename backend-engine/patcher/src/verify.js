import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const COPY_SKIP = new Set(["node_modules", ".next", ".git"]);
const IGNORE_IN_DIFF = new Set(["package-lock.json"]);

// Only these variables reach tests and builds, so AI-written code never sees API keys or tokens.
const ENV_ALLOW = ["PATH", "Path", "SystemRoot", "SYSTEMROOT", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA",
  "ComSpec", "COMSPEC", "PATHEXT", "LANG", "HOMEDRIVE", "HOMEPATH", "ProgramFiles", "ProgramData", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE", "OS",
  "ELECTRON_RUN_AS_NODE"]; // inside the desktop app, this makes our own program run scripts like Node

export function safeEnv(extra = {}) {
  const env = {};
  for (const k of ENV_ALLOW) if (process.env[k] !== undefined) env[k] = process.env[k];
  return { ...env, ...extra };
}

/** Copies the app. keepNodeModules reuses an existing install so extra turns do not reinstall. */
export function copyApp(src, dst, { keepNodeModules = false } = {}) {
  const nm = path.join(dst, "node_modules");
  const hold = dst + ".nm-hold";
  let held = false;
  if (keepNodeModules && fs.existsSync(nm)) {
    try { fs.rmSync(hold, { recursive: true, force: true }); fs.renameSync(nm, hold); held = true; } catch { /* reinstall instead */ }
  }
  fs.rmSync(dst, { recursive: true, force: true });
  fs.cpSync(src, dst, { recursive: true, filter: (p) => !COPY_SKIP.has(path.basename(p)) });
  if (held) fs.renameSync(hold, nm);
}

export function parseTap(out) {
  const results = {};
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^\s*(not ok|ok) \d+ - ((?:SEC|SMOKE): .+?)(?:\s+#.*)?$/);
    if (m) results[m[2]] = m[1] === "ok";
  }
  return results;
}

/** Exact failure text per failing test (assertion message, expected/actual), without stack traces. */
export function parseTapDetails(out) {
  const details = {};
  const lines = out.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*not ok \d+ - ((?:SEC|SMOKE): .+?)(?:\s+#.*)?$/);
    if (!m) continue;
    const block = [];
    for (let j = i + 1; j < lines.length && !/^\s*(not ok|ok) \d+ /.test(lines[j]) && !/^\s*\d+\.\.\d+/.test(lines[j]); j++) block.push(lines[j]);
    let text = block.join("\n").replace(/\n\s+stack:[\s\S]*?(?=\n\s+\.\.\.|$)/, "");
    text = text.split("\n").filter((l) => !/^\s*(duration_ms|type|location|---|\.\.\.)/.test(l)).join("\n").trim();
    details[m[1]] = text.slice(0, 700);
  }
  return details;
}

/** Runs the regression suite inside a copied app folder (secrets stripped from the environment). */
export function runTests(dir, patcherRoot) {
  const r = spawnSync(process.execPath, [path.join(dir, "vibeguard-tests", "run.mjs"), "--tap"], {
    encoding: "utf8",
    timeout: 120000,
    env: safeEnv({ VG_FALLBACK_DIR: patcherRoot }),
  });
  return { results: parseTap(r.stdout || ""), log: (r.stdout || "") + (r.stderr || ""), status: r.status };
}

const tail = (r, n = 60) =>
  ((r.stdout || "") + (r.stderr || "")).replace(/\x1b\[[0-9;]*m/g, "").split(/\r?\n/).filter(Boolean).slice(-n).join("\n");

/** npm install + real `next build`, with dummy Supabase env and no secrets. */
export function runBuild(dir) {
  const env = safeEnv({
    NEXT_TELEMETRY_DISABLED: "1",
    NEXT_PUBLIC_SUPABASE_URL: "https://dummy.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "dummy-anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "dummy-service-key",
  });
  // fixed command string, no user input (shell is needed to launch npm on Windows)
  const install = spawnSync("npm install --no-audit --no-fund --prefer-offline", { cwd: dir, env, shell: true, encoding: "utf8", timeout: 300000 });
  const nextBin = path.join(dir, "node_modules", "next", "dist", "bin", "next");
  if (install.status !== 0 || !fs.existsSync(nextBin)) return { ok: false, step: "install", log: tail(install) };
  const b = spawnSync(process.execPath, [nextBin, "build"], { cwd: dir, env, encoding: "utf8", timeout: 300000 });
  return { ok: b.status === 0, step: "build", log: tail(b) };
}

export function runAuditor(auditorIndex, dir, out) {
  const r = spawnSync(process.execPath, [auditorIndex, "--target", dir, "--out", out], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("Auditor failed: " + (r.stderr || r.stdout));
  return JSON.parse(fs.readFileSync(out, "utf8"));
}

export function listFiles(dir) {
  const out = {};
  (function rec(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (COPY_SKIP.has(e.name) || IGNORE_IN_DIFF.has(e.name)) continue;
      const p = path.join(d, e.name);
      e.isDirectory() ? rec(p) : (out[path.relative(dir, p).split(path.sep).join("/")] = p);
    }
  })(dir);
  return out;
}

export function diffTrees(beforeDir, afterDir) {
  const a = listFiles(beforeDir);
  const b = listFiles(afterDir);
  const changes = [];
  for (const rel of Object.keys(b).sort()) {
    const after = fs.readFileSync(b[rel], "utf8");
    if (!a[rel]) changes.push({ path: rel, status: "added", before: "", after });
    else {
      const before = fs.readFileSync(a[rel], "utf8");
      if (before !== after) changes.push({ path: rel, status: "modified", before, after });
    }
  }
  return changes;
}

/** The gate: all tests pass, the app builds, and no CRITICAL/HIGH findings remain. */
export function evaluateGate({ afterTests, afterAudit, build }) {
  const reasons = [];
  const names = Object.keys(afterTests);
  if (!names.length) reasons.push("No test results were produced");
  for (const n of names) if (!afterTests[n]) reasons.push(`Test still failing: ${n}`);
  if (build && !build.ok && !build.ignored) reasons.push("next build fails on the patched code");
  const left = afterAudit.findings.filter((f) => f.severity === "CRITICAL" || f.severity === "HIGH");
  for (const f of left) reasons.push(`${f.severity} finding remains: ${f.title}`);
  return { passed: reasons.length === 0, reasons };
}
