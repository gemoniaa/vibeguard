import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { finding } from "../util.js";

const CONFIG = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../rules/gitleaks.toml");
const SKIP = /(^|\/)(node_modules|vendor|\.next|dist|build|vibeguard-tests)\/|(^|\/)\.env(\.local)?$/;
const ALREADY = /^(SECRET|HIST|LOGIN-003)/;

/** Turns Gitleaks results into findings. The secret itself is never copied into the report. */
export function parseGitleaks(root, results, existing = [], old = false) {
  const seen = new Set(existing.filter((f) => ALREADY.test(f.rule) || f.rule === "LEAK-001").map((f) => `${f.file}`));
  const out = [];
  for (const r of results || []) {
    const file = path.relative(root, path.resolve(root, r.File)).split(path.sep).join("/");
    if (SKIP.test(file) || seen.has(file)) continue;
    seen.add(file); // one report per file is enough to act on
    out.push(finding({ category: "access-control-secrets", rule: "LEAK-001", severity: "CRITICAL",
      title: old ? `Old commit ${String(r.Commit).slice(0, 7)} contains a secret (${r.RuleID})` : `Secret found in code (${r.RuleID})`,
      file, line: old ? 1 : r.StartLine, snippet: "", fix: "Create a new key, switch off the old one, and keep it outside the code." }));
  }
  return out;
}

function run(mode, root) {
  const report = path.join(os.tmpdir(), `vg-leaks-${process.pid}-${mode}.json`);
  const r = spawnSync("gitleaks", [mode, root, "--config", CONFIG, "--redact", "--no-banner", "--exit-code", "0",
    "--report-format", "json", "--report-path", report], { encoding: "utf8", timeout: 180000 });
  try {
    if (r.status !== 0) return null;
    return JSON.parse(fs.readFileSync(report, "utf8"));
  } catch {
    return null;
  } finally {
    fs.rmSync(report, { force: true });
  }
}

/** Optional: Gitleaks knows many more kinds of keys. Runs locally, sends nothing. */
export function scanGitleaks(root, existing = []) {
  const now = run("dir", root);
  if (!now) return { findings: [], notes: ["Extended secret check NOT run (install it with: winget install gitleaks)."] };
  const findings = parseGitleaks(root, now, existing);
  const past = fs.existsSync(path.join(root, ".git")) ? run("git", root) : [];
  if (past) findings.push(...parseGitleaks(root, past, [...existing, ...findings], true));
  return { findings, notes: past ? [] : ["Extended secret check of old commits NOT run."] };
}
