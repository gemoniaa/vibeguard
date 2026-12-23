import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const TEST = /(\.test\.|\.spec\.|(^|\/)(tests?|vibeguard-tests)\/)/;
const VERIFIED = /constructEvent|construct_event|\bverify\w*\s*\(|\.verify\(|hmac|timingSafeEqual|compare_digest|validateRequest|validate_request|new\s+Webhook\s*\(/i;

/** Is incoming data checked before it is believed? Webhooks, unsafe data loading, outside scripts. */
export function scanTrust(root, files) {
  const out = [];
  for (const file of files) {
    const name = rel(root, file);
    if (TEST.test(name) || !/\.(js|ts|mjs|cjs|jsx|tsx|py|html)$/.test(name)) continue;
    const raw = read(file), py = name.endsWith(".py"), html = name.endsWith(".html");
    const text = py || html ? raw : stripJsComments(raw);
    const add = (index, category, rule, severity, title, fix) => {
      const line = lineOf(text, index);
      out.push(finding({ category, rule, severity, title, file: name, line, snippet: lineText(raw, line), fix }));
    };

    // Webhooks in Express, Flask and FastAPI. Next.js webhook routes are covered by the payment check.
    const re = py
      ? /@(?:app|router|bp|api)\.(?:route|post)\(\s*["'][^"']*(?:webhook|\/hooks?\/)[^"']*["']/gi
      : /\b(?:app|router|server)\.post\(\s*["'`][^"'`]*(?:webhook|\/hooks?\/)[^"'`]*["'`]/gi;
    for (const m of text.matchAll(re)) {
      const rest = text.slice(m.index + m[0].length, m.index + 1500);
      const end = rest.search(py ? /\n@/ : /\b(?:app|router|server)\.(?:get|post|put|patch|delete)\(/);
      if (!VERIFIED.test(end < 0 ? rest : rest.slice(0, end)))
        add(m.index, "payment-logic", "HOOK-001", "CRITICAL", "Webhook accepts messages without checking who sent them", "Verify the provider's signature before using the data.");
    }

    const loads = py ? /\bpickle\.loads?\(|\byaml\.load\((?![^)\n]*SafeLoader)/g : /\bunserialize\(\s*(?:req|request)\b/g;
    for (const m of text.matchAll(loads))
      add(m.index, "injection", "DATA-001", "HIGH", "Data is loaded in a way that can run hidden code", "Use JSON, or yaml.safe_load.");

    for (const m of text.matchAll(/<script\b[^>]*\bsrc=["']https:\/\/(?:cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com)\/[^"']+["'][^>]*>/gi))
      if (!/\bintegrity=/i.test(m[0]))
        add(m.index, "dependencies", "SRI-001", "MEDIUM", "Outside script is loaded without a tamper check", "Add the integrity hash shown by the CDN, with crossorigin.");
  }
  return out;
}
