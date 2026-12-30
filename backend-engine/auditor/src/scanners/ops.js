// Package hygiene, what gets logged, and AI features that can cost money or break.
import path from "node:path";
import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const SKIP = /(\.test\.|\.spec\.|\.cy\.|(^|\/)(tests?|__tests__|cypress|vibeguard-tests)\/)/;
const LOCKS = ["package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", "bun.lock", "bun.lockb"];
const AI_CALL = /\.chat\.completions\.create\(|\.messages\.create\(|\.responses\.create\(|\.generateContent(?:Stream)?\(|\b(?:generateText|streamText)\(\s*\{/;
const SERVER = /export\s+(?:async\s+)?function\s+(?:GET|POST)\b|\b(?:app|router)\.(?:get|post)\(|@(?:app|router|bp|api)\.(?:route|get|post)\(/;
const LOGGED_IN = /auth|session|getUser|current_user|req\.user|request\.user|jwt|clerk|login_required|Depends\(|verify\w*token|x-api-key/i;

export function scanOps(root, files) {
  const out = [];
  const names = new Set(files.map((f) => rel(root, f)));
  const locked = (dir) => LOCKS.some((l) => names.has(dir ? `${dir}/${l}` : l)) || (!!dir && locked(dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : ""));

  for (const file of files) {
    const name = rel(root, file), base = path.basename(name);
    if (SKIP.test(name) || /\.min\./.test(name)) continue;
    const code = /\.(js|ts|mjs|cjs|jsx|tsx|py)$/.test(name);
    if (!code && base !== "package.json") continue;
    const raw = read(file);
    const text = code && !name.endsWith(".py") ? stripJsComments(raw) : raw;
    const add = (category, rule, severity, title, index, fix) => {
      const line = lineOf(text, Math.max(0, index));
      out.push(finding({ category, rule, severity, title, file: name, line, snippet: lineText(raw, line), fix }));
    };

    if (base === "package.json") {
      let pkg;
      try { pkg = JSON.parse(raw); } catch { continue; }
      const deps = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies });
      for (const [dep, version] of deps) {
        if (version === "*" || version === "latest") add("dependencies", "DEP-004", "MEDIUM", `Package "${dep}" can change to any version`, raw.indexOf(`"${dep}"`), "Write an exact or caret version.");
      }
      if (deps.length && !pkg.workspaces && !locked(name.includes("/") ? path.posix.dirname(name) : "")) {
        add("dependencies", "DEP-005", "MEDIUM", "No lock file, so each install can fetch different code", 0, "Run npm install and commit package-lock.json.");
      }
      continue;
    }

    const log = text.match(/(?:console\.(?:log|info|debug|error)|logger\.\w+|\bprint|logging\.\w+)\(\s*(?:[^()\n]*,\s*)?(?:req\.headers|req\.body|request\.headers|request\.json|request\.form)\s*[,)]/);
    if (log) add("error-handling", "LOG-004", "MEDIUM", "Whole requests are written to the logs, including private data", log.index, "Log only the fields you need, never headers or full bodies.");

    const ai = text.match(AI_CALL);
    if (ai && SERVER.test(text)) {
      if (!LOGGED_IN.test(text)) add("rate-limit-ddos", "AI-005", "HIGH", "Anyone can use your paid AI without logging in", ai.index, "Require a login and limit requests per user.");
      if (!/\btry\b|\.catch\(/.test(text)) add("error-handling", "AI-006", "MEDIUM", "Nothing handles the AI service being down", ai.index, "Wrap the call in try/catch and show a friendly fallback message.");
    }
  }
  return out;
}
