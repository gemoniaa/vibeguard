import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const CAT = "payment-logic";
const PAY_PATH = /(checkout|order|payment|subscription|coupon|billing|stripe|webhook)/i;
const ROUTE_RE = /(^|\/)(app\/api\/.*route\.(js|jsx|ts|tsx|mjs)|pages\/api\/.+\.(js|jsx|ts|tsx))$/;
const CLIENT_FIELDS = /^(price|total|amount|subtotal|discount\w*|is_?discounted|unit_?price|coupon_?percent)$/i;

export function scanPayment(root, files) {
  const out = [];
  for (const file of files) {
    const r = rel(root, file);
    if (!ROUTE_RE.test(r) || !PAY_PATH.test(r)) continue;
    const raw = read(file);
    const text = stripJsComments(raw);

    // Webhooks: signature + idempotency
    if (/webhook/i.test(r)) {
      if (!/constructEvent|verifySignature|stripe-signature[\s\S]*verify|timingSafeEqual|hmac/i.test(text)) {
        out.push(finding({
          category: CAT, rule: "PAY-004", severity: "CRITICAL",
          title: "Payment webhook does not verify the provider signature",
          file: r, line: 1, snippet: lineText(raw, 1),
          fix: "Verify the raw body with the provider SDK (e.g. stripe.webhooks.constructEvent) before trusting it.",
        }));
      }
      if (!/event\.id|idempotency|processed_events|already[_ ]processed/i.test(text)) {
        out.push(finding({
          category: CAT, rule: "PAY-005", severity: "MEDIUM",
          title: "Payment webhook has no idempotency check",
          file: r, line: 1, snippet: lineText(raw, 1),
          fix: "Store processed event ids and ignore duplicates.",
        }));
      }
      continue;
    }

    // Client-controlled money fields
    let flagged = false;
    for (const m of text.matchAll(/(?:const|let|var)\s*\{([^}]*)\}\s*=\s*await\s+(?:request|req)\.json\(\)/g)) {
      const bad = m[1].split(",").map((s) => s.trim().split(":")[0].trim()).filter((f) => CLIENT_FIELDS.test(f));
      if (bad.length) {
        const line = lineOf(text, m.index);
        flagged = true;
        out.push(finding({
          category: CAT, rule: "PAY-001", severity: "CRITICAL",
          title: `Server trusts client-sent ${bad.join(", ")} instead of recalculating from the database`,
          file: r, line, snippet: lineText(raw, line),
          fix: "Accept only product id + quantity, then read the price from the products table on the server.",
        }));
      }
    }
    if (!flagged) {
      const m = text.match(/\b(?:body|data|payload)\.(price|total|amount|discount\w*)\b/i);
      if (m) {
        const line = lineOf(text, m.index);
        out.push(finding({
          category: CAT, rule: "PAY-001", severity: "CRITICAL",
          title: `Server trusts client-sent ${m[1]} instead of recalculating from the database`,
          file: r, line, snippet: lineText(raw, line),
          fix: "Recalculate totals and discounts on the server from trusted data.",
        }));
      }
    }

    // Quantity / amount validation
    const q = text.match(/\b(quantity|qty)\b/);
    if (q) {
      const validated = /(quantity|qty)\s*(<=|<|>=|>)\s*\d|Number\.isInteger\s*\(\s*(quantity|qty)|\.positive\(\)|\.min\(\s*1|\.int\(\)/.test(text);
      if (!validated) {
        const line = lineOf(text, q.index);
        out.push(finding({
          category: CAT, rule: "PAY-002", severity: "HIGH",
          title: "Quantity is not validated (zero, negative or fractional values accepted)",
          file: r, line, snippet: lineText(raw, line),
          fix: "Require an integer quantity between 1 and a sane maximum (e.g. Zod z.number().int().min(1).max(100)).",
        }));
      }
    }
  }
  return out;
}
