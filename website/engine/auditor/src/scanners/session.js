// Sessions, password reset and email verification.
import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const AUTH_PATH = /log-?in|sign-?in|auth|session/i;
const SKIP = /(\.test\.|\.spec\.|\.cy\.|(^|\/)(tests?|__tests__|cypress|vibeguard-tests)\/)/;

export function scanSession(root, files) {
  const out = [];
  for (const file of files) {
    const name = rel(root, file);
    if (!/\.(js|ts|mjs|cjs|jsx|tsx|py|html|vue|svelte|toml)$/.test(name) || SKIP.test(name)) continue;
    const raw = read(file);
    const text = /\.(py|html|toml)$/.test(name) ? raw : stripJsComments(raw);
    const add = (rule, severity, title, index, fix) => {
      const line = lineOf(text, index);
      out.push(finding({ category: "access-control-secrets", rule, severity, title, file: name, line, snippet: lineText(raw, line), fix }));
    };
    const each = (re, rule, severity, title, fix) => { for (const m of text.matchAll(re)) add(rule, severity, title, m.index, fix); };

    each(/localStorage\.setItem\(\s*["'`](?:(?:access|refresh|auth|id)[_-]?)?(?:token|jwt)["'`]/gi,
      "SESS-001", "MEDIUM", "Login token is kept where any script on the page can read it",
      "Keep the session in an HttpOnly, Secure cookie set by the server.");
    for (const m of text.matchAll(/expiresIn\s*:\s*["'`](\d+)\s*(d|w|y)["'`]/g)) {
      if (Number(m[1]) * { d: 1, w: 7, y: 365 }[m[2]] > 30) add("SESS-002", "MEDIUM", "Login stays valid for more than 30 days", m.index, "Use a short lifetime with a refresh token.");
    }
    each(/\b\w*(?:token|otp|reset|verification|session)\w*\s*[:=][^;\n]*(?:Math\.random\s*\(|\brandom\.(?:random|randint|choice)\w*\s*\()/gi,
      "RESET-001", "HIGH", "A security code is made with a guessable random number",
      "Use crypto.randomBytes / crypto.randomInt (Python: the secrets module).");
    if (/reset|forgot/i.test(name) && /token/i.test(text) && !/expir|\bttl\b|maxAge|valid_?until/i.test(text)) {
      const m = text.match(/randomBytes|randomUUID|uuidv4|token_urlsafe|token_hex/);
      if (m) add("RESET-002", "MEDIUM", "Password reset link never expires", m.index, "Save an expiry time (for example 30 minutes) and refuse older tokens.");
    }
    if (AUTH_PATH.test(name) && /password/i.test(text)) {
      each(/["'`](?:user|account|e-?mail)(?: address)? (?:not found|does ?n[o']t exist|not registered)|["'`](?:no account|no user (?:found )?with)/gi,
        "LOGIN-006", "MEDIUM", "Login error tells strangers which emails have an account",
        'Show one message for both cases, for example "Wrong email or password".');
    }
    if (/(^|\/)supabase\/config\.toml$/.test(name)) {
      const m = text.match(/\[auth\.email\][^[]*?\benable_confirmations\s*=\s*false/);
      if (m) add("VERIFY-001", "MEDIUM", "People can sign up without proving the email is theirs", m.index + m[0].indexOf("enable_"), "Set enable_confirmations = true (also in the Supabase dashboard).");
    }
  }
  return out;
}
