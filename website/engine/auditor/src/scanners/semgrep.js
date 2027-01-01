import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { rel, read, finding, lineText } from "../util.js";

const RULES = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../rules/taint.yml");
const FIX = {
  "SEM-001": "Use query parameters (placeholders) instead of joining text.",
  "SEM-002": "Never run user input. Use a fixed list of allowed actions.",
  "SEM-003": "Allow only a fixed list of hosts.",
  "SEM-004": "Use only the file name inside one fixed folder.",
  "SEM-005": "Escape the text or send it as JSON.",
};
const SAME = /^(INJ|XSS|SSRF|PATH)-/;

// fetch("/fixed/address") is written by the developer, so no user chooses it
// the same is true of fetch(`/api/list?name=${x}`): the start fixes the address to this website
const FIXED_ADDRESS = /\bfetch\(\s*(?:(["'])(?:(?!\1).)*\1\s*[,)]|`\/[\w-]+[/?])/;

export function parseSemgrep(root, json, existing = []) {
  const seen = new Set(existing.filter((f) => SAME.test(f.rule)).map((f) => `${f.file}:${f.line}`));
  const out = [];
  for (const r of json.results || []) {
    const rule = r.check_id.match(/SEM-\d{3}/)?.[0];
    const file = rel(root, path.resolve(r.path));
    const key = `${file}:${r.start.line}`;
    if (!rule || seen.has(key)) continue;
    const snippet = lineText(read(path.resolve(r.path)), r.start.line);
    if (rule === "SEM-003" && FIXED_ADDRESS.test(snippet) && snippet.split("fetch(").length === 2) continue;
    seen.add(key);
    out.push(finding({ category: "injection", rule, severity: "HIGH", title: r.extra.message, file,
      line: r.start.line, snippet, fix: FIX[rule] }));
  }
  return out;
}

/** Follows user input from where it enters to where it is used. Runs locally, sends nothing. */
export function scanSemgrep(root, existing) {
  const r = spawnSync("semgrep", ["scan", "--config", RULES, "--json", "--quiet", "--metrics=off", "--disable-version-check", root],
    { encoding: "utf8", timeout: 180000, maxBuffer: 50e6, env: { ...process.env, PYTHONUTF8: "1" } });
  try {
    return { findings: parseSemgrep(root, JSON.parse(r.stdout), existing), notes: [] };
  } catch {
    return { findings: [], notes: ["Deep injection check NOT run (install it with: pip install semgrep)."] };
  }
}
