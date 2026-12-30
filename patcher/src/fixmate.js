// FixMate: turns a finding into a ready-to-paste prompt for an AI coding assistant.
// Deterministic (no AI call, nothing leaves the computer) and it never copies secrets.
import fs from "node:fs";
import path from "node:path";
import { EXPLAIN } from "../../dashboard/public/explain.js";
import { HOW } from "../../dashboard/public/howto.js";
import { KEY_PATTERNS } from "../../auditor/src/scanners/secrets.js";

export const ASSISTANTS = {
  cursor: ["Cursor", "Open the affected file and edit it in place. Show me the diff."],
  "claude-code": ["Claude Code", "Read the affected file and the code that calls it, make the change, then run the tests."],
  lovable: ["Lovable", "Change only what is listed here. Do not redesign any page or rename anything."],
  bolt: ["Bolt", "Change only what is listed here. Keep the current dependencies and design."],
  replit: ["Replit", "Edit the existing files in this Repl. Put secrets in the Secrets tool, not in code."],
  gemini: ["Gemini", "You may not be able to see my project. Ask me for any file you need before answering."],
  chatgpt: ["ChatGPT", "You may not be able to see my project. Ask me for any file you need before answering."],
  other: ["Generic AI assistant", "Ask me for any file you need before changing anything."],
};

const SECRET_NAME = /((?:password|passwd|pwd|secret|token|api_?key|private_?key|service_?role|credential)[\w-]*["']?\s*[:=]\s*)(["'`])(?:(?!\2)[^\n])+\2/gi;

/** Blank anything that looks like a secret. Over-redacting is better than leaking. */
export function redact(text) {
  let out = text
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, "<redacted>")
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/:@"']+:[^\s/@"']+@/gi, "$1<redacted>@")
    .replace(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{5,}/g, "<redacted>")
    .replace(SECRET_NAME, "$1$2<redacted>$2")
    .replace(/(\b\w*(?:PASSWORD|SECRET|TOKEN|KEY)\w*\s*=\s*)[^\s"'`;,()]{6,}$/gm, "$1<redacted>")
    // long random-looking strings: letters and digits mixed
    .replace(/(["'`])(?=[^"'`\n]*\d)(?=[^"'`\n]*[A-Za-z])[A-Za-z0-9_\-+/=]{24,}\1/g, "$1<redacted>$1");
  for (const p of KEY_PATTERNS) out = out.replace(p.re, "<redacted>");
  return out;
}

/** A few lines around the problem, or null when there is no real file to read. */
export function codeContext(root, finding, around = 8) {
  if (!root || /^\.env|\/\.env/.test(finding.file)) return null;
  const full = path.resolve(root, finding.file);
  let real;
  try {
    real = fs.realpathSync(full);
    const info = fs.statSync(real);
    if (!real.startsWith(fs.realpathSync(root) + path.sep) || !info.isFile() || info.size > 500_000) return null; // some problems point at a folder
  } catch { return null; }
  // redact the whole file first, so a secret that starts above the window stays hidden
  const lines = redact(fs.readFileSync(real, "utf8")).split(/\r?\n/);
  const from = Math.max(0, finding.line - 1 - around);
  return lines.slice(from, finding.line + around)
    .map((l, i) => `${from + i + 1}${from + i + 1 === finding.line ? " >" : "  "} ${l.slice(0, 200)}`).join("\n");
}

function testSteps(root) {
  const steps = [];
  try {
    const s = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).scripts || {};
    if (s.build) steps.push("Run `npm run build`; it must succeed.");
    if (s.test && !/no test specified/.test(s.test)) steps.push("Run `npm test`; every test must pass.");
  } catch { /* no package.json */ }
  if (!steps.length) steps.push("I found no build or test script, so tell me exactly how to check this by hand.");
  steps.push("Try the normal use of this feature, then try the unsafe input or request and confirm it is refused.");
  return steps;
}

export function buildPrompt({ finding, root, assistant = "other", stack = [], previous = false }) {
  const [name, note] = ASSISTANTS[assistant] || ASSISTANTS.other;
  const info = EXPLAIN[finding.rule];
  const code = codeContext(root, finding);
  const isSecret = finding.rule.startsWith("SECRET") || /^(LEAK|HIST)/.test(finding.rule);
  const location = /^(\(|dns:|url:)/.test(finding.file) ? `${finding.file} (not tied to one line of a file)` : `${finding.file}, line ${finding.line}`;
  const list = (items) => items.map((x) => `- ${x}`).join("\n");

  return redact([
    `You are fixing one security problem in my project. (Prompt prepared for ${name}.)`,
    note,
    previous ? "IMPORTANT: a previous attempt did NOT fix this. A rescan still reports the problem below, so check the real cause instead of repeating the same change." : "",
    `## Problem\n${finding.title}\nSeverity: ${finding.severity}\nRule: ${finding.rule}\nLocation: ${location}\nStack: ${stack.join(", ") || "not detected, ask me"}`,
    info ? `## Root cause and impact\nCause: ${info.what}\nImpact: ${info.risk}` : "## Root cause and impact\nWork this out from the code and explain it to me before changing anything.",
    code ? `## Current code (secrets removed, ">" marks the line)\n\`\`\`\n${code}\n\`\`\`` : "## Current code\nNot included. Open the location above yourself, or ask me for it. Do not guess what it contains.",
    `## What to change\n${finding.fix}${info && info.fix !== finding.fix ? `\n${info.fix}` : ""}`,
    `## Requirements\n${list([
      "Fix the root cause on the server side where possible; hiding it in the browser is not a fix.",
      "Keep all existing features, pages, design and API responses working.",
      "Do not add a new package without telling me why first.",
      "Never write a password, key or token into code. Read it from an environment variable and add only a placeholder to .env.example.",
      "Do not introduce a new vulnerability and do not switch off any existing security check.",
      "Do not silence the warning with comments, renaming or string tricks.",
      ...(isSecret ? ["Treat the old secret as leaked: tell me how to replace it at the provider. Removing it from code is not enough."] : []),
    ])}`,
    `## Files that may need changes\n${list([...(/^(\(|dns:|url:)/.test(finding.file) ? ["The hosting or server configuration"] : [finding.file]), "Only other files that this change really requires (name them first)"])}`,
    `## Expected result\nThe problem "${finding.title}" is gone, and the app behaves the same for honest users.`,
    `## How to test\n${list(testSteps(root || "."))}`,
    "When done, list the files you changed and why. I will rescan the project myself to verify.",
    HOW,
  ].filter(Boolean).join("\n\n"));
}

// ---------- verification ----------
const keyOf = (f) => `${f.rule}|${f.file}|${f.title}`;
const TOOL = { SEM: /semgrep/i, LEAK: /gitleaks|extended secret/i, DEP: /dependenc|osv|package/i, HIST: /old commits/i };

export function mark(finding, report, project) {
  return { project, key: keyOf(finding), rule: finding.rule, title: finding.title, file: finding.file, snippet: finding.snippet,
    count: report.findings.filter((f) => keyOf(f) === keyOf(finding)).length, markedAt: report.generated_at };
}

/** Status of a marked finding, judged only by a newer scan of the same project. */
export function verify(record, report, project) {
  if (!report || project !== record.project || !(report.generated_at > record.markedAt)) return "awaiting";
  const now = report.findings.filter((f) => keyOf(f) === record.key);
  const tool = TOOL[record.rule.split("-")[0]];
  if (!now.length && tool && (report.notes || []).some((n) => tool.test(n) && /not (checked|run|installed)|skipped|unavailable|shallow/i.test(n))) return "not-checked";
  // with several identical titles in one file, one of them may be fixed while others remain
  const gone = !now.length || (now.length < record.count && !now.some((f) => f.snippet === record.snippet));
  return gone ? "resolved" : "unresolved";
}

/** One prompt for everything the automatic fix could not do. */
export function buildBatchPrompt({ findings, assistant = "other", stack = [] }) {
  const [name, note] = ASSISTANTS[assistant] || ASSISTANTS.other;
  const problems = findings.map((f, i) => {
    const info = EXPLAIN[f.rule];
    const where = /^(\(|dns:|url:)/.test(f.file) ? f.file : `${f.file}, around line ${f.line}`;
    const secret = f.rule.startsWith("SECRET") || /^(LEAK|HIST)/.test(f.rule);
    return `${i + 1}. ${f.title}\n   Where: ${where}${info ? `\n   Why it matters: ${info.risk}` : ""}\n   What to change: ${f.fix || info?.fix}${secret ? "\n   This key has leaked: also tell me how to replace it at the provider." : ""}`;
  });
  return redact([
    `Fix these ${findings.length} security problems in my project. (Prompt prepared for ${name}.)`,
    note,
    `Stack: ${stack.join(", ") || "not detected, ask me"}`,
    problems.join("\n\n"),
    "Rules:\n- Fix them one at a time and fix the real cause on the server side.\n- Keep every existing feature, page and design working.\n- Never write a password, key or token into code; use environment variables.\n- Do not hide a warning or switch off a security check.\n- If something must be done on a website (hosting, DNS, a provider account), give me the exact clicks.\n- At the end, list what you changed and how I can test it. I will scan again to verify.",
    HOW,
  ].join("\n\n"));
}
