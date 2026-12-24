import path from "node:path";
import { read, rel, lineOf, lineText, finding } from "../util.js";

const CAT = "access-control-secrets";
const CODE_EXT = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"]);
const SCAN_EXT = new Set([...CODE_EXT, ".json", ".sql", ".yml", ".yaml"]);

const PUBLIC_PREFIX = /^(NEXT_PUBLIC_|VITE_|REACT_APP_|PUBLIC_)/;
const SENSITIVE = /(SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|PASSWD|TOKEN|API_KEY|APIKEY)/i;
const SAFE = /(ANON|PUBLISHABLE|PUBLIC_KEY|_URL$)/i;

export const KEY_PATTERNS = [
  { re: /AKIA[0-9A-Z]{16}/g, sev: "CRITICAL", name: "AWS access key" },
  { re: /sk_live_[A-Za-z0-9_]{10,}/g, sev: "CRITICAL", name: "Live payment secret key" },
  { re: /sk_test_[A-Za-z0-9_]{10,}/g, sev: "HIGH", name: "Test payment secret key" },
  { re: /ghp_[A-Za-z0-9]{36}/g, sev: "CRITICAL", name: "GitHub personal access token" },
  { re: /AIza[0-9A-Za-z_-]{35}/g, sev: "HIGH", name: "Google API key" },
];

// A literal password or token written into a settings file.
const CONFIG_FILE = /(^|\.)(config|settings)\.(js|jsx|ts|mjs|cjs|json|ya?ml)$|^(config|settings)[\w.-]*\.(js|ts|json|ya?ml)$/i;
const LITERAL = /["']?\b\w*(password|passwd|secret|api_?key|auth_?token|access_?token)["']?\s*[:=]\s*(["'`])([^"'`\n$]{4,})\2/gi;
const NOT_REAL = /dummy|placeholder|example|your[-_ ]|xxxx|changeme|<.*>|\*\*\*|^(password|secret|token)$/i;

function isExposedVar(name) {
  return PUBLIC_PREFIX.test(name) && SENSITIVE.test(name) && !SAFE.test(name);
}

export function jwtRole(token) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(Buffer.from(payload, "base64").toString("utf8")).role;
  } catch {
    return null;
  }
}

export function scanSecrets(root, files) {
  const out = [];
  const flaggedLines = new Set();

  for (const file of files) {
    const base = path.basename(file);
    const ext = path.extname(file);
    const isEnv = base.startsWith(".env");
    // .env / .env.local are gitignored by convention; only audit committed env files
    if (base === ".env" || base === ".env.local") continue;
    if (!isEnv && !SCAN_EXT.has(ext)) continue;
    if (base === "package-lock.json") continue;

    const text = read(file);
    const r = rel(root, file);

    // 1) Sensitive variables exposed to the browser via public prefixes
    if (isEnv) {
      for (const m of text.matchAll(/^\s*([A-Z0-9_]+)\s*=/gm)) {
        if (!isExposedVar(m[1])) continue;
        const line = lineOf(text, m.index);
        flaggedLines.add(`${r}:${line}`);
        out.push(finding({
          category: CAT, rule: "SECRET-001", severity: "CRITICAL",
          title: `Sensitive variable ${m[1]} is exposed to the browser`,
          file: r, line, snippet: lineText(text, line).replace(/=.*/, "=<redacted>"),
          fix: `Remove the ${m[1].match(PUBLIC_PREFIX)[0]} prefix, rotate the key, and use it only in server code.`,
        }));
      }
    }
    if (CODE_EXT.has(ext)) {
      for (const m of text.matchAll(/(?:process\.env|import\.meta\.env)\.([A-Z0-9_]+)/g)) {
        if (!isExposedVar(m[1])) continue;
        const line = lineOf(text, m.index);
        flaggedLines.add(`${r}:${line}`);
        out.push(finding({
          category: CAT, rule: "SECRET-001", severity: "CRITICAL",
          title: `Code reads browser-exposed sensitive variable ${m[1]}`,
          file: r, line, snippet: lineText(text, line),
          fix: "Rename without the public prefix and read it only on the server.",
        }));
      }
      // 2) service_role key referenced in client components
      if (/^\s*["']use client["']/m.test(text) && /SERVICE_ROLE/i.test(text)) {
        const idx = text.search(/SERVICE_ROLE/i);
        const line = lineOf(text, idx);
        out.push(finding({
          category: CAT, rule: "SECRET-002", severity: "CRITICAL",
          title: "Supabase service_role key referenced in a client component",
          file: r, line, snippet: lineText(text, line),
          fix: "Move this logic to a server route; never ship the service_role key to the browser.",
        }));
      }
    }

    // 3) Hardcoded key patterns
    for (const p of KEY_PATTERNS) {
      for (const m of text.matchAll(p.re)) {
        if (/dummy|placeholder|example|your[-_]|xxxx|changeme/i.test(m[0])) continue;
        const line = lineOf(text, m.index);
        if (flaggedLines.has(`${r}:${line}`)) continue;
        flaggedLines.add(`${r}:${line}`);
        out.push(finding({
          category: CAT, rule: "SECRET-003", severity: p.sev,
          title: `Hardcoded secret: ${p.name}`,
          file: r, line, snippet: lineText(text, line).replace(m[0], "<redacted>"),
          fix: "Remove from source, rotate the key, and load it from environment variables.",
        }));
      }
    }
    if (CONFIG_FILE.test(base)) {
      for (const m of text.matchAll(LITERAL)) {
        if (NOT_REAL.test(m[3])) continue;
        const line = lineOf(text, m.index);
        if (flaggedLines.has(`${r}:${line}`)) continue;
        flaggedLines.add(`${r}:${line}`);
        out.push(finding({
          category: CAT, rule: "SECRET-006", severity: "HIGH",
          title: "Password or token written directly in a config file",
          file: r, line, snippet: lineText(text, line).replace(m[3], "<redacted>"),
          fix: "Move the value to an environment variable (.env, not committed) and change the password.",
        }));
      }
    }
    for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g)) {
      if (jwtRole(m[0]) !== "service_role") continue;
      const line = lineOf(text, m.index);
      out.push(finding({
        category: CAT, rule: "SECRET-004", severity: "CRITICAL",
        title: "Hardcoded Supabase service_role JWT",
        file: r, line, snippet: lineText(text, line).replace(m[0], "<redacted>"),
        fix: "Remove from source, rotate the key in Supabase, and load it from the server environment.",
      }));
    }
  }
  return out;
}
