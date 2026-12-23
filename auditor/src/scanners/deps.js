import path from "node:path";
import { spawnSync } from "node:child_process";
import { rel, finding, read } from "../util.js";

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

const isReqs = (f) => /^requirements[\w.-]*\.txt$/.test(path.basename(f));

/** Offline checks: Python versions not fixed, and GitHub Actions that can change under you. */
export function scanSupplyChain(root, files) {
  const findings = [];
  for (const file of files) {
    const name = rel(root, file);
    const reqs = isReqs(file), workflow = /(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/.test(name);
    if (!reqs && !workflow) continue;
    read(file).split("\n").forEach((line, i) => {
      if (reqs && /^\s*[A-Za-z0-9][\w.-]*(\[[^\]]*\])?\s*(>=|>|~=|;|#|$)/.test(line))
        findings.push(finding({ category: "dependencies", rule: "DEP-003", severity: "MEDIUM",
          title: "Python package has no fixed version", file: name, line: i + 1, fix: "Write an exact version, like flask==3.0.3." }));
      const use = workflow && line.match(/^\s*(?:-\s*)?uses:\s*["']?([\w.-]+)\/[^@\s"']+@([^\s"'#]+)/);
      if (use && !["actions", "github"].includes(use[1]) && !/^[0-9a-f]{40}$/.test(use[2]))
        findings.push(finding({ category: "dependencies", rule: "ACT-001", severity: "MEDIUM",
          title: "Outside GitHub Action is not locked to one version", file: name, line: i + 1, fix: "Replace the tag with the full commit ID." }));
    });
  }
  return findings;
}

/** Exact versions from requirements*.txt, poetry.lock and uv.lock. */
export function pythonPackages(root, files) {
  const out = [];
  for (const file of files) {
    const lock = ["poetry.lock", "uv.lock"].includes(path.basename(file));
    if (!lock && !isReqs(file)) continue;
    const re = lock ? /^name = "([^"]+)"\r?\nversion = "([^"]+)"/gm : /^[ \t]*([A-Za-z0-9][\w.-]*)(?:\[[^\]]*\])?[ \t]*==[ \t]*([\w.+!-]+)/gm;
    const text = read(file);
    for (const m of text.matchAll(re))
      out.push({ name: m[1], version: m[2], file: rel(root, file), line: text.slice(0, m.index).split("\n").length });
  }
  return out;
}

/** Asks the public OSV database. Sends package names and versions only. */
export async function scanPyDeps(root, files, fetchImpl = fetch) {
  const pkgs = pythonPackages(root, files), findings = [];
  try {
    for (let i = 0; i < pkgs.length; i += 500) {
      const batch = pkgs.slice(i, i + 500);
      const r = await fetchImpl("https://api.osv.dev/v1/querybatch", { method: "POST", signal: AbortSignal.timeout(30000),
        body: JSON.stringify({ queries: batch.map((p) => ({ package: { ecosystem: "PyPI", name: p.name }, version: p.version })) }) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const { results } = await r.json();
      batch.forEach((p, n) => {
        const id = results[n]?.vulns?.[0]?.id;
        if (id) findings.push(finding({ category: "dependencies", rule: "DEP-002", severity: "HIGH",
          title: `Python package "${p.name}" ${p.version} has a known security hole`, file: p.file, line: p.line,
          fix: `Update it. Safe version details: https://osv.dev/vulnerability/${id}` }));
      });
    }
  } catch {
    return { findings, notes: ["Python packages NOT checked (OSV database unavailable)."] };
  }
  return { findings, notes: [] };
}
