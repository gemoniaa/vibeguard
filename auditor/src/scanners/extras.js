import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const ABUSE = "rate-limit-ddos", ACCESS = "access-control-secrets", INJ = "injection";
const RULES = [
  { rule: "DOS-001", cat: ABUSE, severity: "MEDIUM", title: "Very large requests are accepted, so the server can be overloaded",
    re: /\blimit\s*:\s*["'](?:(?:[1-9]\d+)\s*mb|\d+\s*gb)["']|\bsizeLimit\s*:\s*["'](?:(?:[1-9]\d+)\s*mb|\d+\s*gb)["']/gi, fix: "Keep the request limit small, for example 1mb." },
  { rule: "UPL-002", cat: ACCESS, severity: "HIGH", title: "Uploaded files are not checked for type and size",
    re: /\b(?:formData\(\)[\s\S]{0,200}?\.get\(\s*["'](?:file|image|avatar|upload|document|photo)["']|request\.files\b|\.storage\s*\.from\([^)]*\)\s*\.upload\()/g,
    unless: /\.size\b|\.type\b|content_?type|mimetype|MAX_CONTENT_LENGTH|allowed_?(?:file|ext|type)|fileSizeLimit/i, fix: "Allow only the types you need and set a size limit." },
  { rule: "CSRF-002", cat: ACCESS, severity: "HIGH", title: "Protection against forged requests is switched off",
    re: /@csrf_exempt\b|WTF_CSRF_ENABLED["'\]]*\s*=\s*False|\bcsrf\s*:\s*false\b|\.csrf\(\)\.disable\(\)/g, fix: "Turn the protection back on." },
  { rule: "CSRF-003", cat: ACCESS, severity: "MEDIUM", title: "Login cookie is sent to other websites (SameSite=None)",
    re: /sameSite\s*[:=]\s*["']none["']|SESSION_COOKIE_SAMESITE\s*=\s*["']None["']/gi, fix: "Use SameSite Lax or Strict." },
  { rule: "AI-002", cat: INJ, severity: "HIGH", title: "The AI's answer is run or shown as code",
    re: /(?:eval|exec|execSync|new Function)\(\s*[^)\n]*\b(?:completion|choices\[0\]|aiResponse|ai_response|llm\w*)|(?:innerHTML\s*=|dangerouslySetInnerHTML=\{\{\s*__html:)\s*[^;\n}]*\b(?:completion|choices\[0\]|aiResponse|ai_response|llm\w*)/g,
    fix: "Treat AI output as untrusted text." },
  { rule: "AI-003", cat: ABUSE, severity: "MEDIUM", title: "AI calls have no length limit, so costs can explode",
    re: /\.(?:chat\.completions|messages)\.create\(|\b(?:generateText|streamText)\(/g, unless: /max_?(?:output_?|completion_?)?tokens|maxOutputTokens/i, fix: "Set max_tokens and a per-user limit." },
  { rule: "AI-004", cat: ACCESS, severity: "CRITICAL", title: "The AI key is used in the browser, so anyone can take it",
    re: /dangerouslyAllowBrowser\s*:\s*true/g, fix: "Call the AI from your server only." },
  { rule: "BOT-001", cat: ABUSE, severity: "MEDIUM", title: "Sign-up form has no protection against bots",
    re: /\b(?:auth\.signUp|createUserWithEmailAndPassword)\s*\(/g, project: /captcha|turnstile|recaptcha|hcaptcha|botid|arcjet/i, fix: "Add a CAPTCHA such as Cloudflare Turnstile." },
];

export function scanExtras(root, files) {
  const code = files.filter((f) => {
    const n = rel(root, f);
    return /\.(js|ts|mjs|cjs|jsx|tsx|py|html|vue|svelte|toml)$/.test(n) && !/(\.test\.|\.spec\.|(^|\/)(tests?|vibeguard-tests)\/)/.test(n);
  });
  const sources = code.map((file) => ({ name: rel(root, file), raw: read(file) }));
  const out = [];
  for (const r of RULES) {
    if (r.project && sources.some((s) => r.project.test(s.raw))) continue;
    for (const { name, raw } of sources) {
      const text = /\.(py|html|toml)$/.test(name) ? raw : stripJsComments(raw);
      if (r.unless?.test(text)) continue;
      for (const m of text.matchAll(r.re)) {
        const line = lineOf(text, m.index);
        out.push(finding({ category: r.cat, rule: r.rule, severity: r.severity, title: r.title, file: name, line, snippet: lineText(raw, line), fix: r.fix }));
      }
    }
  }
  return out;
}
