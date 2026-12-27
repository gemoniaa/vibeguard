import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const TEST = /(\.test\.|\.spec\.|(^|\/)(tests?|vibeguard-tests)\/)/;
const MONITOR = /@sentry|sentry[-_]sdk|logrocket|datadog|dd-trace|newrelic|rollbar|bugsnag|honeybadger|@logtail|@axiomhq|highlight\.io|opentelemetry/i;
const LOGS = /console\.\w+\(|logger?\.\w+\(|logging\.\w+\(|\baudit\w*\(|captureException|captureMessage/i;
const LOG_CALL = /(?:console\.\w+|logger?\.\w+|logging\.\w+|\bprint)\(([^\n]*)/g;
const SECRET = /\b(?:password|passwd|token|secret|api_?key|otp|cvv|card_?number|authorization|req\.body)\b(?!\s*:)/i;
// Words inside quotes are only text; values inside ${...} are real data.
const values = (args) => args.replace(/`(?:[^`\\]|\\.)*`/g, (t) => (t.match(/\$\{[^}]*\}/g) || []).join(" ")).replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, "");

// Only what is inside the log call's own brackets, not the rest of the line.
function ownArgs(rest) {
  let depth = 0, quote = "";
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i];
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = ""; }
    else if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "(") depth++;
    else if (c === ")" && depth-- === 0) return rest.slice(0, i);
  }
  return rest;
}

/** Would the owner notice an attack, and do the logs themselves leak anything? */
export function scanLogs(root, files) {
  const out = [];
  let server = null, monitored = false;
  for (const file of files) {
    const name = rel(root, file);
    if (/(^|\/)(package\.json|requirements[\w.-]*\.txt|pyproject\.toml)$/.test(name) && MONITOR.test(read(file))) monitored = true;
    if (!/\.(js|ts|mjs|cjs|jsx|tsx|py)$/.test(name) || TEST.test(name)) continue;
    const raw = read(file), py = name.endsWith(".py");
    const text = py ? raw : stripJsComments(raw);
    if (MONITOR.test(text)) monitored = true;
    const nextRoute = /(^|\/)(app\/api\/.*route|pages\/api\/.+)\.(js|ts|mjs)$/.test(name);
    const routes = [...text.matchAll(py
      ? /@(?:app|router|bp|api)\.(?:route|post|put|delete)\(\s*["']([^"']*)["']/g
      : /\b(?:app|router|server)\.(?:post|put|delete)\(\s*["'`]([^"'`]*)["'`]/g)];
    if (nextRoute || routes.length) server ||= name;
    const add = (index, rule, severity, title, fix) => {
      const line = lineOf(text, index);
      out.push(finding({ category: "error-handling", rule, severity, title, file: name, line, snippet: lineText(raw, line), fix }));
    };

    for (const m of text.matchAll(LOG_CALL))
      if (SECRET.test(values(ownArgs(m[1])))) add(m.index, "LOG-002", "HIGH", "Passwords or secret data are written into the logs", "Remove them from the log message.");

    // Login, admin and payment actions should leave a trace.
    const important = /login|signin|admin|password|refund|delete/i;
    if (nextRoute && important.test(name) && !LOGS.test(text)) add(0, "LOG-003", "MEDIUM", "An important action leaves no record", "Log who did it and whether it worked. Never log passwords.");
    routes.forEach((m, i) => {
      if (important.test(m[1]) && !LOGS.test(text.slice(m.index, routes[i + 1]?.index ?? m.index + 1500)))
        add(m.index, "LOG-003", "MEDIUM", "An important action leaves no record", "Log who did it and whether it worked. Never log passwords.");
    });
  }
  if (server && !monitored)
    out.push(finding({ category: "error-handling", rule: "ALERT-001", severity: "MEDIUM", title: "No error alert tool is set up",
      file: "(project-wide)", line: 1, snippet: "", fix: "Add a tool such as Sentry and turn on email alerts (see docs/alerts.md)." }));
  return out;
}
