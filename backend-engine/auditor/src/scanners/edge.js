import path from "node:path";
import { servesWeb } from "../stack.js";
import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const CAT = "rate-limit-ddos";

export const REQUIRED_HEADERS = [
  { name: "Content-Security-Policy", severity: "HIGH", fix: "Add a Content-Security-Policy that limits script/style/frame sources." },
  { name: "Strict-Transport-Security", severity: "HIGH", fix: "Add Strict-Transport-Security: max-age=63072000; includeSubDomains; preload" },
  { name: "X-Frame-Options", severity: "MEDIUM", fix: "Add X-Frame-Options: DENY (or CSP frame-ancestors 'none')." },
  { name: "X-Content-Type-Options", severity: "MEDIUM", fix: "Add X-Content-Type-Options: nosniff" },
  { name: "Referrer-Policy", severity: "MEDIUM", fix: "Add Referrer-Policy: strict-origin-when-cross-origin" },
];

const RATE_RE = /ratelimit|rate-limit|rate_limit|rateLimit|@upstash\/ratelimit|express-rate-limit|limiter|throttle|arcjet|unkey/i;
const SENSITIVE_ROUTE = /(login|signin|sign-in|signup|sign-up|register|auth|password|reset|checkout|order|payment|ai|chat|generate|completion|openai|gemini|otp|verify)/i;
const ROUTE_RE = /(^|\/)(app\/api\/.*route\.(js|jsx|ts|tsx|mjs)|pages\/api\/.+\.(js|jsx|ts|tsx))$/;

/** Which required headers does this text configure? */
export function headersPresent(text) {
  return REQUIRED_HEADERS.filter((h) => new RegExp(h.name, "i").test(text) ||
    (h.name === "X-Frame-Options" && /frame-ancestors/i.test(text)));
}

export function scanEdge(root, files) {
  const out = [];
  const cfg = files.find((f) => /(^|[\\/])next\.config\.(js|mjs|cjs|ts)$/.test(f));
  const mw = files.find((f) => /(^|[\\/])(src[\\/])?(middleware|proxy)\.(js|ts|mjs)$/.test(f));
  const vercel = files.find((f) => /(^|[\\/])vercel\.json$/.test(f));

  const sources = [cfg, mw, vercel].filter(Boolean).map((f) => ({ f, text: stripJsComments(read(f)) }));
  const configured = new Set();
  for (const s of sources) for (const h of headersPresent(s.text)) configured.add(h.name);

  const anchor = cfg || mw || vercel;
  const anchorRel = anchor ? rel(root, anchor) : "(hosting config)";
  const anchorText = anchor ? read(anchor) : "";
  const anchorLine = anchor ? Math.max(1, lineOf(anchorText, anchorText.search(/nextConfig|module\.exports|export default/) )) : 1;

  for (const h of servesWeb(root, files) ? REQUIRED_HEADERS : []) {
    if (configured.has(h.name)) continue;
    out.push(finding({
      category: CAT, rule: "EDGE-001", severity: h.severity,
      title: `Missing security header: ${h.name}`,
      file: anchorRel, line: anchorLine, snippet: anchor ? lineText(anchorText, anchorLine) : "(no config file found)",
      fix: h.fix,
    }));
  }

  // Global rate-limiting middleware?
  const globalLimiter = mw && RATE_RE.test(stripJsComments(read(mw)));

  // Sensitive endpoints without any rate limiting
  for (const file of files) {
    const r = rel(root, file);
    if (!ROUTE_RE.test(r) || !SENSITIVE_ROUTE.test(r.replace(/^.*?api\//, ""))) continue;
    const raw = read(file);
    if (globalLimiter || RATE_RE.test(stripJsComments(raw))) continue;
    const m = raw.match(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b|export\s+const\s+(GET|POST|PUT|PATCH|DELETE)\s*=/);
    const line = m ? lineOf(raw, m.index) : 1;
    out.push(finding({
      category: CAT, rule: "RATE-001", severity: /checkout|payment|order|login|signin|signup|register|password|reset|otp/i.test(r) ? "HIGH" : "MEDIUM",
      title: `No rate limiting on sensitive endpoint /${r.replace(/^.*?api\//, "api/").replace(/\/route\.\w+$/, "")}`,
      file: r, line, snippet: lineText(raw, line),
      fix: "Add rate-limiting middleware (e.g. Upstash Ratelimit) and a Cloudflare rate-limit rule for this path.",
    }));
  }
  return out;
}
