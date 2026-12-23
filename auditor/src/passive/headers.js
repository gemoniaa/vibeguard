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

const live = (url, rule, title, fix) => finding({ category: CAT, rule, severity: "HIGH", title, file: `url:${url}`, line: 1, snippet: "", fix });

/** Passive, read-only: GET requests only. */
export async function checkLiveHeaders(url, fetchImpl = fetch) {
  const get = (u, redirect) => fetchImpl(u, { method: "GET", redirect, signal: AbortSignal.timeout(10000) });
  let res;
  try {
    res = await get(url, "follow");
  } catch (e) {
    if (!/CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(e.cause?.code || "")) throw e;
    return [live(url, "LIVE-004", `HTTPS certificate problem (${e.cause.code})`, "Renew or fix the certificate in your hosting settings.")];
  }
  const out = analyzeHeaders(url, Object.fromEntries([...res.headers.entries()].map(([k, v]) => [k.toLowerCase(), v])));
  // Does the plain http address send visitors to https?
  const plain = url.replace(/^https:/i, "http:");
  try {
    const r = await get(plain, "manual");
    const moved = r.status >= 300 && r.status < 400 && /^https:/i.test(r.headers.get("location") || "");
    if (!moved && r.status < 400) out.push(live(url, "LIVE-003", "Site also opens without HTTPS", "Redirect all http visits to https in your hosting settings."));
  } catch { /* http is closed, which is safe */ }
  return out;
}
