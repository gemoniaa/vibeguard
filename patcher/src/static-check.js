// The test for pages and scripts that have no build step: nothing is run. The code must parse, and a change
// must not use a name that is not defined where it is used (that is what breaks a page when someone clicks).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";

let tools;
function load() {
  if (tools) return tools;
  const from = (dir) => {
    const require = createRequire(path.join(dir, "x.js"));
    return { acorn: require("acorn"), scope: require("eslint-scope") };
  };
  try { return (tools = from(import.meta.dirname)); } catch { /* a fresh checkout on GitHub has nothing installed */ }
  const dir = path.join(os.tmpdir(), "vg-static-tools");
  fs.mkdirSync(dir, { recursive: true });
  spawnSync("npm install --no-save --ignore-scripts --no-audit --no-fund acorn@8 eslint-scope@8", { cwd: dir, shell: true, stdio: "inherit", timeout: 180000 });
  return (tools = from(dir));
}

// names that exist without the app defining them
const BUILT_IN = new Set([...Object.getOwnPropertyNames(globalThis), "window", "document", "location", "history", "navigator",
  "localStorage", "sessionStorage", "alert", "confirm", "prompt", "event", "self", "require", "module", "exports", "__dirname",
  "__filename", "arguments", "FormData", "DOMParser", "XMLHttpRequest", "FileReader", "Image", "Audio", "Node", "Element",
  "HTMLElement", "Option", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "matchMedia", "scrollTo", "open", "print"]);

/** Names a script uses but never defines. Throws SyntaxError when it does not parse. */
export function undefinedNames(code, sourceType = "script") {
  const { acorn, scope } = load();
  const ast = acorn.parse(code, { ecmaVersion: "latest", sourceType, ranges: true, allowReturnOutsideFunction: true, allowHashBang: true });
  const manager = scope.analyze(ast, { ecmaVersion: 2022, sourceType, childVisitorKeys: null, fallback: "iteration" });
  const top = manager.globalScope.set;
  return new Set(manager.globalScope.through.map((r) => r.identifier.name).filter((n) => !top.has(n) && !BUILT_IN.has(n)));
}

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** All classic scripts of one page share their top level, and so do its onclick="..." handlers. */
function pageCode(html, readLocal) {
  const scripts = [], modules = [];
  const rest = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (all, attrs, body) => {
    const type = attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i)?.[1]?.toLowerCase();
    const src = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
    if (type && !["text/javascript", "module"].includes(type)) return "";
    const code = src ? readLocal(src) : body;
    (type === "module" ? modules : scripts).push(code);
    return "";
  });
  for (const m of rest.matchAll(/\son[a-z]+\s*=\s*"([^"]*)"/gi)) {
    const code = `(function () {${decode(m[1])}\n});`;
    try { load().acorn.parse(code, { ecmaVersion: "latest" }); scripts.push(code); } catch { /* not ours to judge */ }
  }
  return { scripts: scripts.join("\n;\n"), modules };
}

/** What is wrong with one file, as a list of short texts. */
export function fileProblems(file, source, readLocal = () => "") {
  const ext = path.extname(file).toLowerCase();
  try {
    if (ext === ".json") { JSON.parse(source); return []; }
    if (ext === ".html" || ext === ".htm") {
      const { scripts, modules } = pageCode(source, readLocal);
      return [...undefinedNames(scripts), ...modules.flatMap((m) => [...undefinedNames(m, "module")])].map((n) => `${n} is not defined`);
    }
    if ([".js", ".mjs", ".cjs"].includes(ext)) {
      const module = ext === ".mjs" || /^\s*(import|export)\s/m.test(source);
      return [...undefinedNames(source, module ? "module" : "script")].map((n) => `${n} is not defined`);
    }
  } catch (e) {
    if (e instanceof SyntaxError) return ["does not parse"];
    throw e;
  }
  return [];
}

/** Problems the new text has and the old text did not. */
export function newProblems(file, before, after) {
  const had = new Set(fileProblems(file, before));
  // a file that could not be read before (JSX, for example) cannot be judged
  if (had.has("does not parse")) return [];
  return fileProblems(file, after).filter((p) => !had.has(p));
}

/** Every problem of every page and script of a project. null: there is nothing here that can be checked. */
export function projectProblems(dir) {
  const found = new Set();
  let checked = 0;
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      if (["node_modules", ".git", ".next", "dist", "build", "vendor"].includes(e.name) || /\.min\.js$/.test(e.name)) continue;
      const file = path.posix.join(rel, e.name);
      if (e.isDirectory()) { walk(file); continue; }
      if (!/\.(html?|m?js|cjs|json)$/i.test(e.name) || /(^|\/)(package-lock|tsconfig[^/]*)\.json$/.test(file)) continue;
      const full = path.join(dir, file);
      if (fs.statSync(full).size > 2_000_000) continue;
      const local = (src) => {
        const at = path.resolve(src.startsWith("/") ? dir : path.dirname(full), `.${path.sep}${src.split("?")[0]}`);
        return !/^(https?:)?\/\//.test(src) && at.startsWith(path.resolve(dir)) && fs.existsSync(at) ? fs.readFileSync(at, "utf8") : "";
      };
      if (!/\.json$/i.test(e.name)) checked++;
      for (const problem of fileProblems(file, fs.readFileSync(full, "utf8"), local)) found.add(`${file}: ${problem}`);
    }
  };
  walk("");
  return checked ? found : null;
}
