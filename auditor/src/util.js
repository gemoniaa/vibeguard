import fs from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "dist", "build", "coverage", ".vercel", "vibeguard-tests", "venv", ".venv", "__pycache__", "vendor"]);

/** Recursively list files (sorted, deterministic). */
export function walk(root) {
  const out = [];
  (function rec(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) rec(p);
      else out.push(p);
    }
  })(root);
  return out.sort();
}

export const rel = (root, p) => path.relative(root, p).split(path.sep).join("/");
const blank = (t) => t.replace(/[^\n]/g, " ");
export const read = (p) => {
  const text = fs.readFileSync(p, "utf8");
  // Code shown to readers inside <pre> is only text. Keep line numbers.
  return /\.html?$/i.test(p) ? text.replace(/(<pre\b[^>]*>)([\s\S]*?)(<\/pre>)/gi, (m, a, b, c) => a + blank(b) + c) : text;
};
export const lineOf = (text, index) => text.slice(0, index).split("\n").length;
export const lineText = (text, line) => (text.split("\n")[line - 1] || "").trim().slice(0, 160);

/** Blank out comments but keep newlines, so line numbers stay correct. */
export function stripSqlComments(sql) {
  const blank = (m) => m.replace(/[^\n]/g, " ");
  return sql.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/--[^\n]*/g, blank);
}

export function finding(o) {
  return {
    category: o.category,
    rule: o.rule,
    severity: o.severity,
    title: o.title,
    file: o.file,
    line: o.line,
    snippet: o.snippet || "",
    fix: o.fix,
  };
}

/** Blank out JS/TS comments (string-aware) but keep newlines, so line numbers stay correct. */
export function stripJsComments(code) {
  let out = "";
  let q = null;
  const n = code.length;
  for (let i = 0; i < n; ) {
    const c = code[i];
    const d = code[i + 1];
    if (q) {
      out += c;
      if (c === "\\") { out += d ?? ""; i += 2; continue; }
      if (c === q || (c === "\n" && q !== "`")) q = null;
      i++;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { q = c; out += c; i++; continue; }
    if (c === "/" && d === "/") {
      while (i < n && code[i] !== "\n") { out += " "; i++; }
      continue;
    }
    if (c === "/" && d === "*") {
      const end = code.indexOf("*/", i + 2);
      const stop = end === -1 ? n : end + 2;
      out += code.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/** Tiny .env loader (no dependencies). Never overrides variables already set. */
export function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
