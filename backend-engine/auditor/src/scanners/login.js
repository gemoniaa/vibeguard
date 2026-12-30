import path from "node:path";
import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const RULES = [
  { rule: "LOGIN-001", severity: "MEDIUM", title: "Passwords shorter than 8 characters are accepted",
    re: /password\w*\s*(?:\??\.\s*length\s*<|:\s*z\.string\(\)\.min\()\s*[1-7]\b|password[^\n]{0,80}\bminlength\s*[=:]\s*["'{]?[1-7]\b|minimum_password_length\s*=\s*[1-7]\b/gi,
    fix: "Require at least 8 characters." },
  { rule: "LOGIN-002", severity: "MEDIUM", title: "Login token never expires",
    re: /\bjwt\.sign\((?![^;]*(?:expiresIn|\bexp\b))[^;]*\)/g, fix: 'Add { expiresIn: "1h" }.' },
  { rule: "LOGIN-003", severity: "HIGH", title: "The key that signs logins is written in the code",
    re: /\bjwt\.(?:sign|verify|encode|decode)\(\s*[^,;()]+,\s*["'][^"'\n]+["']|\b(?:session|cookieSession)\(\s*\{[^}]*\bsecret\s*:\s*["'][^"'\n]+["']|\bSECRET_KEY["'\]]*\s*=\s*["'][^"'\n]+["']/g,
    fix: "Move it to an environment variable and use a long random value." },
  { rule: "LOGIN-004", severity: "CRITICAL", title: "Password is compared as plain text, so it is stored unprotected",
    re: /\b(?:user|account|row|record|admin)\w*(?:\.|\[["'])password(?:["']\])?\s*(?:===?|!==?)\s*(?:req|request|body|password\b)/gi,
    fix: "Store a bcrypt or argon2 hash and compare with the library." },
];

export function scanLogin(root, files) {
  const out = [];
  for (const file of files) {
    const name = rel(root, file);
    if (!/\.(js|ts|mjs|cjs|jsx|tsx|py|html|vue|svelte|toml)$/.test(name) || /(\.test\.|\.spec\.|(^|\/)(tests?|vibeguard-tests)\/)/.test(name)) continue;
    const raw = read(file);
    const text = /\.(py|html|toml)$/.test(path.basename(name)) ? raw : stripJsComments(raw);
    // Saving a user's password in a file that never hashes anything.
    const saves = /\binsert(?:One|Many)?\(|\bUsers?\.create\(|\bUser\(\s*[^)]*password\s*=/.test(text);
    if (saves && !/hash\w*\s*\(|scrypt|pbkdf2|\.auth\./i.test(text)) {
      const m = text.match(/\bpassword\b\s*(?=[,}\n]\s*)(?<=[{,]\s*password)|\bpassword\s*[:=]\s*(?:req|request)\b/);
      if (m) out.push(finding({ category: "access-control-secrets", rule: "LOGIN-005", severity: "CRITICAL", title: "Password is saved without protection (no hashing)",
        file: name, line: lineOf(text, m.index), snippet: lineText(raw, lineOf(text, m.index)), fix: "Hash it with bcrypt or argon2 before saving." }));
    }
    for (const r of RULES) {
      for (const m of text.matchAll(r.re)) {
        const line = lineOf(text, m.index);
        // The snippet is left empty for keys, so the key itself never reaches a report.
        out.push(finding({ category: "access-control-secrets", rule: r.rule, severity: r.severity, title: r.title, file: name, line,
          snippet: r.rule === "LOGIN-003" ? "" : lineText(raw, line), fix: r.fix }));
      }
    }
  }
  return out;
}
