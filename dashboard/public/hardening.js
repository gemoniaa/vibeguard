import { HOW } from "./howto.js";

// Extra protection: the 11 items. "rules" are what the code check can really see for each one.
// An item with no rules is never called a problem: it is offered as a prompt only.
export const ITEMS = [
  { name: "Firewall (WAF)", rules: null, ask: "Turn on a web application firewall for my hosting (for example Vercel Firewall or Cloudflare WAF)." },
  { name: "DDoS protection", rules: /^(RATE|DOS)-/, ask: "Add DDoS protection: rate limits, request size limits and my host's attack protection." },
  { name: "Block SSRF in link requests", rules: /^SSRF-/, ask: "Block SSRF: the server must only fetch allowed hosts and never private or internal addresses, also after redirects." },
  { name: "Encrypt sensitive data", rules: /^(PRIV-00[12]|LOGIN-00[45])$/, ask: "Find sensitive personal fields and encrypt them at rest. Keep the key outside the code and do not lose existing data." },
  { name: "mTLS between services", rules: null, ask: "If my own services call each other, secure those calls with mutual TLS." },
  { name: "Signed links that expire", rules: /^UPL-00[45]$/, ask: "Serve private files only through signed links that expire within minutes or hours." },
  { name: "Same text for every login error", rules: /^LOGIN-006$/, ask: "Show one identical message for every failed login or password reset." },
  { name: "Show logged-in devices", rules: null, ask: "Add a page that lists a user's logged-in devices and lets them sign out one or all." },
  { name: "Access gateway on admin", rules: /^ADMIN-/, ask: "Protect admin pages and routes with a server-side gateway: admin role check and a second login step." },
  { name: "Restrict outgoing traffic", rules: null, ask: "Allow my server to connect only to the outside hosts it really needs." },
  { name: "Tamper-proof audit log", rules: null, ask: "Keep an append-only audit log of logins, admin actions and payments that the app cannot edit or delete." },
];

/** What the last check can truthfully say about one item. */
export function state(item, findings) {
  if (!item.rules) return { key: "optional", label: "Not checked" };
  const n = findings.filter((f) => item.rules.test(f.rule)).length;
  return n ? { key: "found", label: `${n} found above` } : { key: "clear", label: "Nothing found in code" };
}

export const prompt = (item) => `${item.ask}
First look at my code and hosting setup and tell me if this applies to my app. If it does not, say so and change nothing.
If it does, make the smallest change, do not break existing features, never write secret keys in code, and tell me how to test it.

${HOW}`;
