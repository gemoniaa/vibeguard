import dns from "node:dns/promises";
import { finding } from "../util.js";

const CAT = "anti-phishing-hygiene";
const COMMON_SELECTORS = ["default", "google", "selector1", "selector2", "k1", "s1", "s2", "mail", "dkim", "resend", "mandrill", "smtp"];

async function txt(name) {
  try {
    return (await dns.resolveTxt(name)).map((parts) => parts.join(""));
  } catch (e) {
    if (["ENOTFOUND", "ENODATA", "ENOENT"].includes(e.code)) return [];
    throw e;
  }
}

/** Pure analysis, easy to unit test. */
export function analyzeEmailDns({ domain, spf, dmarc, dkimSelectorsFound }) {
  const out = [];
  const f = (rule, severity, title, fix) =>
    out.push(finding({ category: CAT, rule, severity, title, file: `dns:${domain}`, line: 1, snippet: "", fix }));

  if (!spf) {
    f("DNS-001", "HIGH", "No SPF record found", `Add a TXT record on ${domain}: "v=spf1 include:<your-mail-provider> -all"`);
  } else if (/\+all\b|\s\?all\b/.test(spf)) {
    f("DNS-001", "CRITICAL", "SPF allows any sender (+all / ?all)", "Change the SPF ending to -all (or ~all) so only your mail providers can send.");
  } else if (!/[-~]all\b/.test(spf)) {
    f("DNS-001", "MEDIUM", "SPF record has no -all / ~all ending", "End the SPF record with -all (or ~all).");
  }

  if (!dmarc) {
    f("DNS-002", "HIGH", "No DMARC record found", `Add a TXT record on _dmarc.${domain}: "v=DMARC1; p=quarantine; rua=mailto:you@${domain}"`);
  } else {
    const p = (dmarc.match(/\bp=(\w+)/i) || [])[1]?.toLowerCase();
    if (p === "none") f("DNS-002", "MEDIUM", "DMARC policy is p=none (monitoring only)", "Move to p=quarantine, then p=reject once reports look clean.");
    if (!/\brua=/i.test(dmarc)) f("DNS-002", "MEDIUM", "DMARC has no rua= reporting address", "Add rua=mailto:... to receive spoofing reports.");
  }

  if (!dkimSelectorsFound.length) {
    f("DNS-003", "MEDIUM", "No DKIM record found for common selectors",
      "Enable DKIM in your mail provider and publish its key. (Passive check only tries common selector names, so confirm manually.)");
  }
  return out;
}

export async function checkDomainDns(domain) {
  const records = await txt(domain);
  const spf = records.find((r) => /^v=spf1/i.test(r)) || null;
  const dmarc = (await txt(`_dmarc.${domain}`)).find((r) => /^v=DMARC1/i.test(r)) || null;
  const dkimSelectorsFound = [];
  for (const s of COMMON_SELECTORS) {
    const r = await txt(`${s}._domainkey.${domain}`);
    if (r.some((x) => /v=DKIM1|k=rsa|p=/i.test(x))) dkimSelectorsFound.push(s);
  }
  return { raw: { spf, dmarc, dkimSelectorsFound }, findings: analyzeEmailDns({ domain, spf, dmarc, dkimSelectorsFound }) };
}
