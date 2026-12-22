import path from "node:path";
import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const CAT = "anti-phishing-hygiene";
const CODE_EXT = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs"]);

/** Static checks on cookies + MFA/passkey support. */
export function scanHygiene(root, files) {
  const out = [];
  const code = files.filter((f) => CODE_EXT.has(path.extname(f)));
  let usesAuth = false;
  let mfaSeen = false;

  for (const file of code) {
    const r = rel(root, file);
    const raw = read(file);
    const text = stripJsComments(raw);

    if (/supabase|next-auth|lucia|clerk|auth\.signIn|signInWith/i.test(text)) usesAuth = true;
    if (/\.mfa\.|mfa\.enroll|mfa\.challenge|webauthn|passkey|totp|authenticator/i.test(text)) mfaSeen = true;

    // Cookie options set in code
    for (const m of text.matchAll(/(?:cookies\(\)\.set|cookies\.set|res\.cookie|setCookie|serialize)\s*\(([\s\S]*?)\)\s*;?/g)) {
      const body = m[1];
      const line = lineOf(text, m.index);
      const miss = [];
      if (!/httpOnly\s*:\s*true/i.test(body)) miss.push("HttpOnly");
      if (!/secure\s*:\s*(true|process\.env)/i.test(body)) miss.push("Secure");
      if (!/sameSite\s*:\s*["']?(lax|strict)/i.test(body)) miss.push("SameSite");
      if (miss.length) {
        out.push(finding({
          category: CAT, rule: "COOKIE-001", severity: "HIGH",
          title: `Cookie set without ${miss.join(", ")}`,
          file: r, line, snippet: lineText(raw, line),
          fix: "Set httpOnly: true, secure: true and sameSite: 'lax' (or 'strict') on session cookies.",
        }));
      }
    }
  }

  if (usesAuth && !mfaSeen) {
    out.push(finding({
      category: CAT, rule: "MFA-001", severity: "MEDIUM",
      title: "No MFA / passkey support detected in the auth flow",
      file: "(project-wide)", line: 1, snippet: "",
      fix: "Enable Supabase MFA (TOTP) or passkeys and require it for admin accounts. MFA is the strongest defence against phished passwords.",
    }));
  }
  return out;
}
