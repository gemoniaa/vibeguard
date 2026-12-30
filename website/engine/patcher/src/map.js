// Project map: who imports whom and which page calls which API. Pattern based, so it can miss things.
import fs from "node:fs";
import path from "node:path";

const CODE = /\.(m?[jt]sx?|cjs|vue|svelte|astro|html|py)$/i;
const SKIP = new Set(["node_modules", ".git", ".next", "dist", "build", "venv", ".venv", "__pycache__", "vendor"]);
const all = (re, text) => [...text.matchAll(re)].map((m) => m[1]);

/** Names other files depend on: exports and server routes. */
export function surface(code) {
  const names = [
    ...all(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([\w$]+)/g, code),
    ...all(/export\s*\{([^}]*)\}/g, code).flatMap((g) => g.split(",").map((x) => x.trim().split(/\s+as\s+/).pop()).filter(Boolean)),
    ...(/export\s+default\b/.test(code) ? ["default"] : []),
    ...all(/(?:module\.)?exports\.([\w$]+)\s*=/g, code),
    ...[...code.matchAll(/\b(?:app|router)\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)/g)].map((m) => `route ${m[1].toUpperCase()} ${m[2]}`),
    ...[...code.matchAll(/@\w+\.(route|get|post|put|delete)\(\s*["']([^"']+)/g)].map((m) => `route ${m[1].toUpperCase()} ${m[2]}`),
  ];
  return [...new Set(names)];
}

export function projectMap(dir) {
  const map = {};
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const p = path.posix.join(rel, e.name);
      if (SKIP.has(e.name)) continue;
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && CODE.test(e.name)) {
        const code = fs.readFileSync(path.join(dir, p), "utf8");
        map[p] = {
          imports: all(/(?:from\s+|require\(\s*|import\(\s*|<script[^>]+src=)["']([./@][^"']*)["']/g, code),
          exports: surface(code),
          calls: all(/(?:fetch|axios(?:\.\w+)?)\(\s*["'`](\/[^"'`?$]*)/g, code),
        };
      }
    }
  };
  walk("");
  return map;
}

const bare = (p) => p.replace(/\.[^./]+$/, "").replace(/\/index$/, "");
const resolves = (from, spec, target) => {
  const full = spec.startsWith(".") ? path.posix.join(path.posix.dirname(from), spec) : spec.replace(/^[@~]?\//, "");
  return bare(full) === bare(target) || bare(target).endsWith(`/${bare(full)}`);
};
const apiPath = (file) => file.match(/(?:^|\/)(?:app|pages)(\/api\/.*)$/)?.[1].replace(/(\/route)?\.[^./]+$/, "").replace(/\/index$/, "");

/** Plain-text notes about one file, given to the AI before it edits. */
export function notesFor(map, file) {
  const users = Object.entries(map).filter(([f, m]) => f !== file && (m.imports.some((s) => resolves(f, s, file))
    || (apiPath(file) && m.calls.includes(apiPath(file))) || m.calls.some((c) => (map[file]?.exports || []).some((x) => x.startsWith("route ") && x.endsWith(` ${c}`))))).map(([f]) => f);
  return [`Used by: ${users.join(", ") || "no file found"}`, `Must keep these: ${map[file]?.exports.join(", ") || "none"}`].join("\n");
}

/** Throws when an edit removes something other code may rely on. */
export function checkConnections(before, after) {
  const now = new Set(surface(after));
  const lost = surface(before).filter((x) => !now.has(x));
  if (lost.length) throw new Error(`edit removes things other files may use: ${lost.join(", ")}`);
}
