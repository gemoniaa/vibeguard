import path from "node:path";
import { spawnSync } from "node:child_process";
import { rel, finding } from "../util.js";

/** Turn `npm audit --json` output into findings (serious, direct packages only). */
export function parseNpmAudit(json, file) {
  return Object.values(json.vulnerabilities || {})
    .filter((v) => v.isDirect && (v.severity === "high" || v.severity === "critical"))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((v) => finding({ category: "dependencies", rule: "DEP-001", severity: v.severity.toUpperCase(),
      title: `Package "${v.name}" has a known security hole`, file, line: 1,
      fix: v.fixAvailable ? `Update it: npm install ${v.fixAvailable.name || v.name}@${v.fixAvailable.version || "latest"}` : "No safe version yet. Consider replacing it." }));
}

/** Asks the npm registry about locked packages. Sends package names and versions only. */
export function scanDeps(root, files) {
  const findings = [], notes = [];
  for (const lock of files.filter((f) => path.basename(f) === "package-lock.json")) {
    const r = spawnSync("npm audit --package-lock-only --ignore-scripts --json", { cwd: path.dirname(lock), shell: true, encoding: "utf8", timeout: 60000, maxBuffer: 20e6 });
    try {
      const json = JSON.parse(r.stdout);
      if (!json.vulnerabilities) throw new Error("no result");
      findings.push(...parseNpmAudit(json, rel(root, lock)));
    } catch {
      notes.push(`Dependencies NOT checked for ${rel(root, lock)} (npm audit unavailable).`);
    }
  }
  return { findings, notes };
}
