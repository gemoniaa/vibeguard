import test from "node:test";
import assert from "node:assert/strict";
import { analyzeEmailDns } from "../src/passive/dns.js";
import { analyzeHeaders } from "../src/passive/headers.js";
import { headersPresent } from "../src/scanners/edge.js";

test("DNS: missing SPF/DMARC/DKIM are flagged", () => {
  const r = analyzeEmailDns({ domain: "x.com", spf: null, dmarc: null, dkimSelectorsFound: [] });
  assert.deepEqual(r.map((f) => f.rule).sort(), ["DNS-001", "DNS-002", "DNS-003"]);
});

test("DNS: healthy records give no findings", () => {
  const r = analyzeEmailDns({
    domain: "x.com", spf: "v=spf1 include:_spf.google.com -all",
    dmarc: "v=DMARC1; p=reject; rua=mailto:a@x.com", dkimSelectorsFound: ["google"],
  });
  assert.equal(r.length, 0);
});

test("DNS: DMARC p=none and SPF +all are flagged", () => {
  const r = analyzeEmailDns({ domain: "x.com", spf: "v=spf1 +all", dmarc: "v=DMARC1; p=none", dkimSelectorsFound: ["s1"] });
  assert.ok(r.some((f) => f.title.includes("+all") && f.severity === "CRITICAL"));
  assert.ok(r.some((f) => f.title.includes("p=none")));
});

test("Headers: all five missing", () => {
  assert.equal(analyzeHeaders("https://x.com", {}).length, 5);
});

test("Headers: all present gives zero findings", () => {
  const h = {
    "content-security-policy": "default-src 'self'", "strict-transport-security": "max-age=1",
    "x-frame-options": "DENY", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
  };
  assert.equal(analyzeHeaders("https://x.com", h).length, 0);
});

test("Config header detection", () => {
  const found = headersPresent("headers: [{key:'X-Frame-Options'},{key:'Referrer-Policy'}]").map((h) => h.name);
  assert.deepEqual(found.sort(), ["Referrer-Policy", "X-Frame-Options"]);
});
