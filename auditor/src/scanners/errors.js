import path from "node:path";
import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const CODE = /\.(js|ts|mjs|cjs|jsx|tsx|py)$/;
const TEST = /(\.test\.|\.spec\.|(^|\/)(tests?|vibeguard-tests)\/)/;

/** Will the app fail safely? Debug mode, unhandled crashes and missing error pages. */
export function scanErrors(root, files) {
  const out = [];
  const all = files.filter((f) => CODE.test(f) && !TEST.test(rel(root, f)));
  const texts = new Map(all.map((f) => [f, read(f)]));
  // An Express error handler takes four arguments and covers every route.
  const handled = [...texts.values()].some((t) => /\(\s*(err|error)\b[^)]*,\s*req\b[^)]*,\s*res\b[^)]*,\s*next\b|express-async-errors/.test(t));

  for (const file of all) {
    const name = rel(root, file), raw = texts.get(file), py = file.endsWith(".py");
    const text = py ? raw : stripJsComments(raw);
    const add = (index, rule, severity, title, fix) => {
      const line = lineOf(text, index);
      out.push(finding({ category: "error-handling", rule, severity, title, file: name, line, snippet: lineText(raw, line), fix }));
    };

    if (py) {
      const django = /(^|\/)settings[^/]*\.py$/.test(name) ? "|^DEBUG\\s*=\\s*True\\b" : "";
      for (const m of text.matchAll(new RegExp(`(?:\\.run|FastAPI|Flask)\\([^)\\n]*\\bdebug\\s*=\\s*True${django}`, "gm")))
        add(m.index, "ERR-003", "HIGH", "Debug mode is switched on, so visitors can see your code", "Set debug to False in production.");
      continue;
    }

    const nextRoute = /(^|\/)(app\/(.*\/)?route|pages\/api\/.+)\.(js|ts|mjs)$/.test(name);
    const re = nextRoute
      ? /export\s+(?:default\s+)?async\s+function\s*\w*\s*\(/g
      : handled ? null : /\b(?:app|router|server)\.(?:get|post|put|patch|delete)\(\s*["'`][^"'`]*["'`][^\n]*?\basync\b/g;
    if (!re) continue;
    const starts = [...text.matchAll(re)];
    starts.forEach((m, i) => {
      const body = text.slice(m.index, starts[i + 1]?.index ?? m.index + 2000);
      if (/\bawait\b/.test(body) && !/\btry\s*\{|\.catch\(/.test(body))
        add(m.index, "ERR-002", "MEDIUM", "A failure in this route is not handled", "Wrap the work in try/catch and return a general message.");
    });
  }

  const names = files.map((f) => rel(root, f));
  const page = names.find((n) => /(^|\/)app\/(.*\/)?page\.(js|jsx|tsx)$/.test(n));
  if (page && !names.some((n) => /(^|\/)app\/(.*\/)?(global-)?error\.(js|jsx|tsx)$/.test(n)))
    out.push(finding({ category: "error-handling", rule: "PAGE-001", severity: "MEDIUM",
      title: "No friendly error page for crashes", file: page.slice(0, page.indexOf("app/") + 3), line: 1, snippet: "", fix: "Add app/error.js with a simple message." }));
  return out;
}
