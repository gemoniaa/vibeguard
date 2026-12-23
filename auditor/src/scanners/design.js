import fs from "node:fs";
import path from "node:path";
import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

export const DESIGN_FILE = "vibeguard.design.json";

/** Plain yes/no questions about the owner's business rules. */
export const QUESTIONS = [
  { key: "paid", ask: "Does your app sell anything (products or plans)?" },
  { key: "admin", ask: "Are there things only an admin should do?" },
  { key: "premium", ask: "Are some features only for paying users?" },
  { key: "coupons", ask: "Do you have coupons, referral rewards or free trials?" },
  { key: "balance", ask: "Do you keep wallet money, credits, points or stock?" },
  { key: "verified", ask: "Must users verify their email or phone before using the app?" },
  { key: "backups", ask: "Are database backups on AND have you tried restoring one?" },
];

const SERVER = String.raw`(?:req\.body|body|payload|data)\.`;
const CHECKS = [
  { need: "paid", rule: "DES-001", severity: "CRITICAL", title: "The app's user can set their own plan or payment status",
    re: /\.(?:insert|update|upsert|create)\(\s*\{[^}]*\b(?:is_?paid|paid|is_?premium|plan|subscription_status|payment_status)\s*(?=[,}])|\b(?:is_?paid|is_?premium|plan|payment_status)\s*:\s*(?:req\.body|body|payload)\./g,
    fix: "Change plan or payment status only from the verified payment webhook." },
  { need: "admin", rule: "DES-002", severity: "CRITICAL", title: "The app's user can choose their own role",
    re: new RegExp(String.raw`\b(?:role|is_?admin)\s*:\s*${SERVER}(?:role|is_?admin)\b|\.(?:insert|update|upsert|create)\(\s*\{[^}]*\b(?:role|is_?admin)\s*(?=[,}])`, "g"),
    fix: "Never take role from the user. Set it on the server by hand or by an admin." },
  { need: "premium", rule: "DES-003", severity: "HIGH", title: "Paid access is read from the browser, so it can be faked",
    re: /(?:localStorage|sessionStorage)\s*(?:\.getItem\(\s*|\.|\[\s*)["']?(?:is_?premium|is_?pro|plan|paid|subscription)/gi,
    fix: "Check the plan on the server before giving the paid feature." },
  { need: "coupons", rule: "DES-004", severity: "HIGH", title: "A coupon or reward may be used again and again",
    re: /^(?=[^\n]*(?:coupon|promo|referral))[^\n]*(?:\.eq\(|findOne|findUnique|where\b)/gim,
    unless: /used_?(?:count|at|by)?\b|max_?(?:uses|redemptions)|redeemed|usage_?limit|already|expires?/i,
    fix: "Record who used it, set a use limit and an end date." },
  { need: "balance", rule: "DES-005", severity: "HIGH", title: "Balance or stock can be spent twice by fast repeated requests",
    re: /\b(?:balance|credits|points|stock|quantity_left)\s*:\s*[\w.]*\b(?:balance|credits|points|stock|quantity_left)\s*[-+]/g,
    fix: "Change it in one database step (increment, transaction or a database function)." },
  { need: "verified", rule: "DES-006", severity: "HIGH", title: "Accounts are marked verified without any proof",
    re: /\b(?:email_?confirm(?:ed)?|email_?verified|phone_?verified|is_?verified)\s*:\s*true\b|enable_confirmations\s*=\s*false/gi,
    fix: "Mark as verified only after the user clicks the link or enters the code." },
];

export function loadDesign(root) {
  const file = path.join(root, DESIGN_FILE);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
}

/** Checks only the rules the owner said matter. */
export function scanDesign(root, files) {
  let answers;
  try { answers = loadDesign(root); }
  catch { return { findings: [], notes: [`Business rule checks NOT run: ${DESIGN_FILE} is not valid JSON.`] }; }
  if (!answers) return { findings: [], notes: ["Business rule checks NOT run (answer the questions with: npm run design)."] };
  const active = CHECKS.filter((c) => answers[c.need] === true);
  const findings = [];
  for (const file of files) {
    const name = rel(root, file);
    if (!/\.(js|ts|mjs|cjs|jsx|tsx|py|html|vue|svelte|toml)$/.test(name) || /(\.test\.|\.spec\.|(^|\/)(tests?|vibeguard-tests)\/)/.test(name)) continue;
    const raw = read(file);
    const text = /\.(py|html|toml)$/.test(name) ? raw : stripJsComments(raw);
    for (const c of active) {
      if (c.unless?.test(text)) continue;
      for (const m of text.matchAll(c.re)) {
        const line = lineOf(text, m.index);
        findings.push(finding({ category: "payment-logic", rule: c.rule, severity: c.severity, title: c.title, file: name, line, snippet: lineText(raw, line), fix: c.fix }));
      }
    }
  }
  if (answers.backups === false)
    findings.push(finding({ category: "error-handling", rule: "BKP-001", severity: "MEDIUM", title: "No tested backup: lost data may be gone forever",
      file: "(project-wide)", line: 1, snippet: "", fix: "Turn on automatic backups and restore one once to test it." }));
  return { findings, notes: [] };
}
