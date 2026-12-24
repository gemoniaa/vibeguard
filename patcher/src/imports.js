import fs from "node:fs";
import path from "node:path";
import { isBuiltin } from "node:module";

const JS = /\b(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["']([^"'\n]+)["']/g;
const PY = /^[ \t]*(?:from\s+([A-Za-z_]\w*)|import\s+([A-Za-z_]\w*))/gm;
const PY_STDLIB = new Set("abc asyncio base64 collections contextlib copy csv dataclasses datetime decimal enum functools hashlib hmac html http io ipaddress itertools json logging math os pathlib random re secrets shlex shutil sqlite3 string subprocess sys tempfile threading time traceback typing urllib uuid".split(" "));
const SKIP = new Set(["node_modules", ".git", ".next", "venv", ".venv"]);

function* files(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* files(full); else yield full;
  }
}

/** What the project already has installed (JS) or already imports (Python). */
export function known(dir) {
  const js = new Set(), py = new Set(PY_STDLIB);
  for (const f of files(dir)) {
    if (path.basename(f) === "package.json") {
      try {
        const p = JSON.parse(fs.readFileSync(f, "utf8"));
        for (const k of ["dependencies", "devDependencies", "peerDependencies"]) Object.keys(p[k] || {}).forEach((n) => js.add(n));
      } catch { /* a broken package.json adds nothing */ }
    } else if (f.endsWith(".py")) {
      for (const m of fs.readFileSync(f, "utf8").matchAll(PY)) py.add(m[1] || m[2]);
    }
  }
  return { dir, js, py };
}

/** Refuse a fix that imports something the app does not have: it would not even start. */
export function checkImports(file, before, after, have) {
  if (!have) return;
  if (file.endsWith(".py")) {
    for (const m of after.matchAll(PY)) {
      const name = m[1] || m[2];
      if (!have.py.has(name)) throw new Error(`edit imports "${name}", which this project does not use. Do not add new packages`);
    }
  } else if (/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(file)) {
    const old = new Set([...before.matchAll(JS)].map((m) => m[1]));
    for (const [, spec] of after.matchAll(JS)) {
      if (old.has(spec) || isBuiltin(spec) || /^[@~]\//.test(spec)) continue;
      if (spec.startsWith(".")) {
        const base = path.join(have.dir, path.dirname(file), spec);
        if (["", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".json", "/index.js", "/index.ts"].some((x) => fs.existsSync(base + x))) continue;
        throw new Error(`edit imports "${spec}", a file that does not exist`);
      }
      const name = spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");
      if (!have.js.has(name)) throw new Error(`edit imports "${name}", which is not installed. Do not add new packages`);
    }
  }
}
