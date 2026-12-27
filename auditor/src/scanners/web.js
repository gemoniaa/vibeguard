import path from "node:path";
import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const JS = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".vue", ".svelte", ".html"]);
const SKIP = /(^|\/)(tests?|__tests__|vendor|public\/vendor)\/|\.(test|spec|min)\./;
const ESCAPED = /escape|esc\(|sanitize|DOMPurify|encodeURI/i;

// Places in code where data arrives from outside the program.
const SOURCE = /\blocation\.(?:search|hash|href|pathname)\b|\bdocument\.(?:URL|referrer|cookie)\b|URLSearchParams|searchParams|\.value\b|\b(?:local|session)Storage\b|\b(?:e|ev|evt|event)\.data\b|\bfetch\s*\(|\baxios\b|\.json\s*\(|\bsupabase\b|\bgetDocs?\s*\(|\breq(?:uest)?\.(?:query|body|params)\b|\bprompt\s*\(/;

/** Names that visibly receive outside data in this file (follows assignments, loops and callbacks). */
function outsideNames(text) {
  const names = new Set();
  const uses = (s) => SOURCE.test(s) || [...names].some((n) => new RegExp(`(?<![.\\w$])${n.replace(/\$/g, "\\$")}(?![\\w$])`).test(s));
  const add = (list) => {
    for (const n of list.match(/[A-Za-z_$][\w$]*/g) || []) names.add(n);
  };
  for (let pass = 0; pass < 3; pass++) {
    for (const m of text.matchAll(/\b(?:const|let|var)\s+(\{[^}=]*\}|\[[^\]=]*\]|[A-Za-z_$][\w$]*)\s*=\s*([^;\n]+)/g)) if (uses(m[2])) add(m[1]);
    for (const m of text.matchAll(/\bfor\s*\(\s*(?:const|let|var)\s+(\{[^}]*\}|[A-Za-z_$][\w$]*)\s+of\s+([^)\n]+)/g)) if (uses(m[2])) add(m[1]);
    for (const m of text.matchAll(/([^;\n]*?)\.(?:forEach|map|then|filter)\(\s*(?:async\s*)?(?:function\s*)?\(?\s*(\{[^}]*\}|[A-Za-z_$][\w$]*)/g)) if (uses(m[1])) add(m[2]);
  }
  return uses;
}

/** The parts of an HTML write that are not fixed text. */
const inserted = (chunk) => [
  ...[...chunk.matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1]),
  chunk.replace(/^[^=(]*[=(]/, "").replace(/`[^`]*`|"[^"]*"|'[^']*'/g, " "),
];

const WEEK = 604800;
const seconds = (expr) => expr.split("*").reduce((n, part) => n * Number(part.trim().replace(/_/g, "")), 1);

/** Signed links that stay valid longer than a week, and server fetches of an address taken from the request. */
function extraChecks(text, raw, file, browser) {
  const out = [];
  const add = (rule, severity, title, index, fix) => {
    const line = lineOf(text, index);
    out.push(finding({ category: rule === "SSRF-001" ? "injection" : "access-control-secrets", rule, severity, title, file, line, snippet: lineText(raw, line), fix }));
  };
  for (const m of text.matchAll(/(?:createSignedUrls?\(\s*[^,()]+,\s*|getSignedUrl\([^;]{0,200}?expiresIn:\s*)(\d[\d_]*(?:\s*\*\s*\d[\d_]*)*)\s*[,)}]/g)) {
    if (seconds(m[1]) > WEEK) add("UPL-005", "MEDIUM", "A signed file link stays valid for more than a week", m.index, "Let signed links expire within minutes or hours.");
  }
  // a file that already limits hosts is left alone
  if (browser || /allow(?:ed)?_?(?:list|hosts?|urls?|domains?)|\.hostname\b/i.test(text)) return out;
  const names = [
    ...[...text.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?req(?:uest)?\.(?:query|body|params)\b/g)].map((m) => m[1]),
    ...[...text.matchAll(/\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*(?:await\s+)?req(?:uest)?\.(?:query|body|params|json\(\))/g)].flatMap((m) => m[1].split(",").map((s) => s.split(":").pop().trim())),
  ].filter((n) => /^[A-Za-z_]\w*$/.test(n));
  for (const n of new Set(names)) {
    const m = text.match(new RegExp(`\\b(?:fetch|axios(?:\\.\\w+)?|got)\\(\\s*${n}\\s*[,)]`));
    if (m) add("SSRF-001", "HIGH", "Server fetches a web address chosen by the user (SSRF)", m.index, "Allow only a fixed list of hosts.");
  }
  return out;
}

const RULES = [
  { rule: "XSS-001", cat: "injection", severity: "HIGH", title: "Outside data is written into HTML without escaping (XSS)",
    re: /\.(?:innerHTML|outerHTML)\s*\+?=\s*`[^`]*\$\{[^`]*`|\.(?:innerHTML|outerHTML)\s*\+?=\s*[^;\n`'"]*["'][^;\n]*\+|insertAdjacentHTML\([^,]+,\s*`[^`]*\$\{[^`]*`/g,
    ok: ESCAPED, fix: "Use textContent, or escape every value before adding it to HTML." },
  { rule: "XSS-002", cat: "injection", severity: "HIGH", title: "dangerouslySetInnerHTML without sanitising (XSS)",
    re: /dangerouslySetInnerHTML=\{\{\s*__html:[^}]*\}/g, ok: /sanitize|DOMPurify|JSON\.stringify/i,
    fix: "Sanitise with DOMPurify, or render as plain text." },
  { rule: "INJ-001", cat: "injection", severity: "HIGH", title: "eval / new Function runs text as code",
    re: /(?<![.\w])eval\s*\(|new\s+Function\s*\(/g, fix: "Remove eval; parse data with JSON.parse." },
  { rule: "INJ-002", cat: "injection", severity: "CRITICAL", title: "SQL built from variables (SQL injection)",
    re: /\.(?:query|execute|raw|\$queryRawUnsafe|\$executeRawUnsafe)\(\s*(?:`[^`]*\b(?:select|insert|update|delete)\b[^`]*\$\{|f["'][^"'\n]*\b(?:select|insert|update|delete)\b[^\n]*\{|["'][^"'\n]*\b(?:select|insert|update|delete)\b[^"'\n]*["']\s*[+%])/gi,
    fix: "Use parameterised queries (placeholders), never string joining." },
  { rule: "INJ-003", cat: "injection", severity: "CRITICAL", title: "Shell command built from variables (command injection)",
    re: /\b(?:exec|execSync)\(\s*(?:`[^`]*\$\{|[^,)\n]*\b(?:req|request)\.)|os\.system\(\s*f["']|subprocess\.\w+\([^\n]*shell\s*=\s*True/g,
    fix: "Pass arguments as a list and do not use a shell." },
  { rule: "AUTH-001", cat: "access-control-secrets", severity: "CRITICAL", title: "Password checked in the browser (login can be bypassed)",
    re: /\b\w*(?:pass|pwd|pin)\w*(?:\.value)?(?:\.\w+\(\))*\s*(?:===|!==|==|!=)\s*(?!["']{2})(?:["'`]|\w*(?:expected|correct|real)\w*)|(?:===|!==)\s*(?:expected|correct|real|admin)\w*(?:pass|pwd|pin)\w*/gi,
    browserOnly: true, fix: "Verify passwords on the server or with your auth provider (e.g. Supabase Auth)." },
  { rule: "CORS-001", cat: "access-control-secrets", severity: "MEDIUM", title: "CORS allows every website",
    re: /Access-Control-Allow-Origin["']?\s*[,:]\s*["']\*|\bcors\(\s*\)|allow_origins\s*=\s*\[\s*["']\*/g,
    fix: "List only your own domains." },
  { rule: "SSRF-001", cat: "injection", severity: "HIGH", title: "Server fetches a web address chosen by the user (SSRF)",
    re: /\b(?:fetch|axios(?:\.\w+)?|got|requests\.\w+|urlopen)\(\s*(?:req(?:uest)?\.(?:query|body|args|form|json)\b|[\w.]*searchParams\.get\()/g,
    fix: "Allow only a fixed list of hosts." },
  { rule: "PATH-001", cat: "injection", severity: "HIGH", title: "File path is built from user input (path traversal)",
    re: /\b(?:readFile|readFileSync|createReadStream|writeFile|writeFileSync|unlink|sendFile)\(\s*[^;\n]*\b(?:req|request)\.(?:query|params|body|args)\b|\bopen\(\s*request\.(?:args|form)/g,
    ok: /basename\(/, fix: "Use only the file name (path.basename) inside a fixed folder." },
  { rule: "AI-001", cat: "injection", severity: "HIGH", title: "User text is mixed into the AI's system instructions (prompt injection)",
    re: /role["']?\s*:\s*["']system["']\s*,\s*content["']?\s*:\s*(?:`[^`]*\$\{|[^}\n]*\b(?:req|request|body)\.)|\bsystem\s*:\s*`[^`]*\$\{\s*(?:req|request|body|input|userInput|message)\b/g,
    fix: "Keep instructions fixed and send user text as a separate user message." },
  { rule: "UPL-001", cat: "access-control-secrets", severity: "HIGH", title: "File uploads accept any type or size",
    re: /\bmulter\(\s*(?:\)|\{[^}]*\})/g, ok: /fileFilter[\s\S]*limits|limits[\s\S]*fileFilter/, fix: "Set size limits and allow only the file types you need." },
  { rule: "ERR-001", cat: "error-handling", severity: "MEDIUM", title: "Internal error details are sent to the user",
    re: /(?:\.json|\.send|jsonify)\(\s*(?:\{[^}\n]*\b(?:err|error|e)\.(?:stack|message)\b|(?:err|error|e)\b\s*\)|\{[^}\n]*str\((?:e|err)\))/g,
    fix: "Show a general message and log the details on the server." },
  { rule: "LOG-001", cat: "error-handling", severity: "MEDIUM", title: "Errors are silently ignored, so attacks go unnoticed",
    re: /catch\s*(?:\(\s*\w*\s*\))?\s*\{\s*\}|except[^:\n]*:\s*\n\s*pass\b/g, serverOnly: true,
    fix: "Log the error on the server." },
  { rule: "CSRF-001", cat: "access-control-secrets", severity: "HIGH", title: "Cookie login without protection against forged requests (CSRF)",
    re: /\b(?:express-session|cookieSession)\s*\(|\bsession\(\s*\{/g, when: (t) => !/csrf|csurf|sameSite/i.test(t),
    fix: "Set sameSite on the session cookie or add a CSRF token." },
];

/** Stack-independent code checks: XSS, injection, browser-side auth, CORS. */
export function scanWeb(root, files) {
  const out = [];
  for (const file of files) {
    const ext = path.extname(file);
    const r = rel(root, file);
    if (!(JS.has(ext) || ext === ".py") || SKIP.test(r)) continue;
    const raw = read(file);
    if (raw.split("\n").some((l) => l.length > 5000)) continue; // minified bundle
    const text = ext === ".py" ? raw.replace(/#[^\n]*/g, (m) => " ".repeat(m.length)) : ext === ".html" ? raw : stripJsComments(raw);
    const fromOutside = outsideNames(text);
    const browser = ext === ".html" || ext === ".vue" || ext === ".svelte" || /^\s*["']use client["']/m.test(raw);

    if (ext !== ".py") out.push(...extraChecks(text, raw, r, browser));
    for (const rule of RULES) {
      if (rule.browserOnly && !browser) continue;
      if (rule.serverOnly && browser) continue;
      if (rule.when && !rule.when(text)) continue;
      let count = 0;
      for (const m of text.matchAll(rule.re)) {
        const stop = text.indexOf("\n", m.index + m[0].length);
        const chunk = text.slice(m.index, stop === -1 ? undefined : stop);
        if (rule.ok?.test(chunk)) continue;
        const line = lineOf(text, m.index);
        // Say "outside data" only when the code shows it. Otherwise report it as unconfirmed.
        const known = rule.rule !== "XSS-001" || inserted(chunk).some(fromOutside);
        out.push(finding({ category: rule.cat, rule: known ? rule.rule : "XSS-003", severity: known ? rule.severity : "LOW",
          title: known ? rule.title : "Text is added as HTML without escaping (source not confirmed)",
          file: r, line, snippet: lineText(raw, line), fix: rule.fix }));
        if (++count === 5) break; // keep the report readable
      }
    }
  }
  return out;
}
