// Live Guard: watches a folder and speaks up when a saved file gets a new serious problem.
// Runs on this computer only. No AI and no network are used.
import fs from "node:fs";
import path from "node:path";
import { walk, rel, read, lineOf } from "../../auditor/src/util.js";
import { scanSecrets, KEY_PATTERNS } from "../../auditor/src/scanners/secrets.js";
import { scanWeb } from "../../auditor/src/scanners/web.js";

const CODE = /\.([cm]?[jt]sx?|html|json|py|php|rb|go|java|cs|sql|vue|svelte|astro|ya?ml|toml)$/i;
const IGNORE = /(^|\/)(node_modules|\.git|\.next|dist|build|coverage|venv|\.venv|vendor|__pycache__)(\/|$)|(^|\/)\.env|lock\.json$/;
const MAX_BYTES = 500_000;

/** Serious problems in one file, as the code shows them. */
export function checkFile(root, file) {
  const name = rel(root, file);
  let stat;
  try { stat = fs.statSync(file); } catch { return []; }
  if (!stat.isFile() || stat.size > MAX_BYTES || !CODE.test(name) || IGNORE.test(name)) return [];
  const found = [...scanSecrets(root, [file]), ...scanWeb(root, [file])].filter((f) => f.severity === "CRITICAL" || f.severity === "HIGH");
  // real key formats are looked for in every code file, also .html and .py
  const text = read(file);
  for (const p of KEY_PATTERNS) {
    for (const m of text.matchAll(p.re)) {
      const line = lineOf(text, m.index);
      if (!found.some((f) => f.line === line && f.rule.startsWith("SECRET"))) found.push({ rule: "SECRET-KEY", severity: p.sev, title: `${p.name} is written in this file`, file: name, line, snippet: m[0] });
    }
  }
  return found;
}

// line numbers move while typing, so a problem is known by its rule and text
const key = (f) => `${f.rule}|${f.snippet || f.title}`;

/** Problems already there are remembered quietly; only new ones are reported. */
export function watchFolder(root, onNew, { wait = 700 } = {}) {
  const known = new Map();
  for (const file of walk(root)) {
    try { known.set(rel(root, file), new Set(checkFile(root, file).map(key))); } catch { /* unreadable file */ }
  }
  const timers = new Map();
  const look = (name) => {
    try {
      const found = checkFile(root, path.join(root, name));
      const before = known.get(name) || new Set();
      known.set(name, new Set(found.map(key)));
      const fresh = found.filter((f) => !before.has(key(f)));
      if (fresh.length) onNew(fresh);
    } catch { /* the file is being written; the next save is checked */ }
  };
  const watcher = fs.watch(root, { recursive: true }, (_, changed) => {
    if (!changed) return;
    const name = String(changed).split(path.sep).join("/");
    if (IGNORE.test(name) || !CODE.test(name)) return;
    clearTimeout(timers.get(name));
    timers.set(name, setTimeout(() => look(name), wait));
  });
  watcher.on("error", () => {});
  return { stop() { watcher.close(); for (const t of timers.values()) clearTimeout(t); } };
}
