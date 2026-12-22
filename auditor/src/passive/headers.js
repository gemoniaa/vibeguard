import { finding } from "../util.js";
import { REQUIRED_HEADERS } from "../scanners/edge.js";

const CAT = "rate-limit-ddos";

/** Pure analysis of response headers (lowercase-keyed object). */
export function analyzeHeaders(url, h) {
  const out = [];
  for (const req of REQUIRED_HEADERS) {
    const has = h[req.name.toLowerCase()] ||
      (req.name === "X-Frame-Options" && /frame-ancestors/i.test(h["content-security-policy"] || ""));
    if (has) continue;
    out.push(finding({
      category: CAT, rule: "LIVE-001", severity: req.severity,
      title: `Live site is missing header: ${req.name}`,
      file: `url:${url}`, line: 1, snippet: "", fix: req.fix,
    }));
  }
  if (h["x-powered-by"]) {
    out.push(finding({
      category: CAT, rule: "LIVE-002", severity: "MEDIUM",
      title: `Server reveals technology via X-Powered-By: ${h["x-powered-by"]}`,
      file: `url:${url}`, line: 1, snippet: "", fix: "Set poweredByHeader: false in next.config.",
    }));
  }
  return out;
}

/** Passive, read-only: a single HEAD/GET request. */
export async function checkLiveHeaders(url) {
  const res = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(10000) });
  const h = Object.fromEntries([...res.headers.entries()].map(([k, v]) => [k.toLowerCase(), v]));
  if (!url.startsWith("https://")) {
    return analyzeHeaders(url, { ...h, "strict-transport-security": h["strict-transport-security"] });
  }
  return analyzeHeaders(url, h);
}
