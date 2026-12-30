import path from "node:path";
import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const CODE = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".py"]);
const SKIP = /(^|\/)(tests?|__tests__)\/|\.(test|spec|min)\./;
const ACCESS = "access-control-secrets";

const RULES = [
  ["AUTH-002", ACCESS, "CRITICAL", "Login token is read without verifying it", /\bjwt\.decode\s*\(|jwtDecode\s*\(|verify_signature["']?\s*:\s*False/g, "Verify the token signature (jwt.verify).", (t) => !/jwt\.verify|jwtVerify|getUser\s*\(/.test(t)],
  ["CRYPTO-001", ACCESS, "HIGH", "Weak hashing used for passwords", /createHash\(\s*["'](?:md5|sha1)["']\s*\)|hashlib\.(?:md5|sha1)\s*\(/g, "Use bcrypt or argon2.", (t) => /password|passwd/i.test(t)],
  ["TLS-001", ACCESS, "HIGH", "Secure connection checking is turned off", /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED["'\]]*\s*=\s*["']?0|\bverify\s*=\s*False/g, "Remove the setting that disables certificate checks."],
  ["REDIR-001", ACCESS, "MEDIUM", "Redirect goes to an address taken from the user", /redirect\(\s*(?:req\.(?:query|body)\.|[\w.]*searchParams\.get\(|request\.args)/g, "Allow only your own paths."],
  ["SAAS-001", "payment-logic", "CRITICAL", "Plan, role or credits are taken from the user's request", /\{[^}\n]*\b(?:plan|isPro|isPremium|is_admin|isAdmin|role|credits)\b[^}\n]*\}\s*=\s*(?:await\s+(?:req|request)\.json\(\)|req\.body)|(?:req\.body|body)\.(?:plan|isPro|isPremium|isAdmin|is_admin|credits)\b/g, "Read the plan and role from your database, not from the request."],
];

export function scanSaas(root, files) {
  const out = [];
  for (const file of files) {
    const r = rel(root, file);
    if (!CODE.has(path.extname(file)) || SKIP.test(r)) continue;
    const raw = read(file);
    const text = path.extname(file) === ".py" ? raw : stripJsComments(raw);
    for (const [rule, category, severity, title, re, fix, when] of RULES) {
      if (when && !when(text)) continue;
      for (const m of text.matchAll(re)) {
        const line = lineOf(text, m.index);
        out.push(finding({ category, rule, severity, title, file: r, line, snippet: lineText(raw, line), fix }));
        break;
      }
    }
  }
  // A real .env that git would upload
  const env = files.find((f) => rel(root, f) === ".env");
  const ignore = files.find((f) => rel(root, f) === ".gitignore");
  if (env && !(ignore && /^\s*(\*\*\/|\/)?(\.env\*?|\*\.env)\s*$/m.test(read(ignore)))) {
    out.push(finding({ category: ACCESS, rule: "SECRET-005", severity: "CRITICAL", title: ".env file is not ignored by git",
      file: ".env", line: 1, fix: "Add .env to .gitignore. If it was already pushed, change every key in it." }));
  }
  return out;
}
