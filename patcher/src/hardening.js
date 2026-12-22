// Cloudflare WAF / rate-limit config builder + human hardening checklist.
const RATE_PERIOD = 10;        // seconds (free plans only allow 10s; adjust for paid plans)
const MITIGATION = 10;

const path = (...p) => "(" + p.map((x) => `starts_with(http.request.uri.path, "${x}")`).join(" or ") + ")";

export function buildCloudflareRules() {
  const rateLimit = [
    { description: "VibeGuard: rate limit checkout and payments", paths: ["/api/checkout", "/api/orders", "/api/payments"], requests: 10 },
    { description: "VibeGuard: rate limit auth endpoints", paths: ["/api/auth", "/api/login", "/api/signup", "/api/register", "/api/password"], requests: 10 },
    { description: "VibeGuard: rate limit AI endpoints", paths: ["/api/ai", "/api/chat", "/api/generate"], requests: 10 },
  ].map((r) => ({
    description: r.description,
    expression: path(...r.paths),
    action: "block",
    enabled: true,
    ratelimit: { characteristics: ["cf.colo.id", "ip.src"], period: RATE_PERIOD, requests_per_period: r.requests, mitigation_timeout: MITIGATION },
  }));

  const custom = [
    {
      description: "VibeGuard: block probes for secrets and git data",
      expression: '(http.request.uri.path contains "/.env") or (http.request.uri.path contains "/.git") or (http.request.uri.path contains "/wp-admin")',
      action: "block",
      enabled: true,
    },
  ];

  const tfRule = (r) => {
    const rl = r.ratelimit
      ? `\n    ratelimit {\n      characteristics     = ["cf.colo.id", "ip.src"]\n      period              = ${r.ratelimit.period}\n      requests_per_period = ${r.ratelimit.requests_per_period}\n      mitigation_timeout  = ${r.ratelimit.mitigation_timeout}\n    }`
      : "";
    return `  rules {\n    description = "${r.description}"\n    expression  = ${JSON.stringify(r.expression)}\n    action      = "${r.action}"\n    enabled     = true${rl}\n  }`;
  };
  const terraform = [
    "# VibeGuard Cloudflare config (Terraform provider v4 syntax)",
    'variable "zone_id" { type = string }',
    "",
    'resource "cloudflare_ruleset" "vibeguard_rate_limit" {',
    "  zone_id = var.zone_id",
    '  name    = "VibeGuard rate limiting"',
    '  kind    = "zone"',
    '  phase   = "http_ratelimit"',
    rateLimit.map(tfRule).join("\n"),
    "}",
    "",
    'resource "cloudflare_ruleset" "vibeguard_waf_custom" {',
    "  zone_id = var.zone_id",
    '  name    = "VibeGuard custom WAF rules"',
    '  kind    = "zone"',
    '  phase   = "http_request_firewall_custom"',
    custom.map(tfRule).join("\n"),
    "}",
    "",
  ].join("\n");

  return { rateLimit: { phase: "http_ratelimit", rules: rateLimit }, custom: { phase: "http_request_firewall_custom", rules: custom }, terraform };
}

/**
 * Optional one-click apply. PUT replaces a phase's rules, so we first read the
 * existing rules and keep every rule that is not ours (description "VibeGuard:...").
 */
export async function applyCloudflare({ token, zoneId, ruleset, fetchImpl = fetch }) {
  const url = `https://api.cloudflare.com/client/v4/zones/${zoneId}/rulesets/phases/${ruleset.phase}/entrypoint`;
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  const get = await fetchImpl(url, { headers });
  let existing = [];
  if (get.ok) existing = (await get.json()).result?.rules || [];
  else if (get.status !== 404) throw new Error(`Cloudflare read failed (${get.status})`);

  const kept = existing.filter((r) => !String(r.description || "").startsWith("VibeGuard:"));
  const put = await fetchImpl(url, { method: "PUT", headers, body: JSON.stringify({ rules: [...kept, ...ruleset.rules] }) });
  if (!put.ok) throw new Error(`Cloudflare update failed (${put.status})`);
  return { kept: kept.length, added: ruleset.rules.length };
}

export function buildChecklist({ tables = [], renamedVars = [] }) {
  return `# VibeGuard hardening checklist

Code fixes are in the pull request. These items need **you** (code alone cannot fix them).

## 1. Secrets
${renamedVars.length ? renamedVars.map((v) => `- [ ] **Rotate** the key behind \`${v}\`: it was exposed to every browser. Create a new one, put it in server-only env vars (Vercel -> Settings -> Environment Variables), and delete the old one.`).join("\n") : "- [ ] No exposed variables found."}

## 2. Supabase
${tables.length ? `- [ ] Run \`supabase/02_vibeguard_rls.sql\` in a **staging** project first (tables: ${tables.join(", ")}), test the app, then run it in production.` : "- [ ] RLS migration not needed."}
- [ ] Supabase Dashboard -> Authentication -> enable MFA (TOTP) and require it for admin accounts.

## 3. Cloudflare (edge protection)
- [ ] Add your domain to Cloudflare and point the nameservers at it (free plan is fine).
- [ ] Turn on Proxy (orange cloud) for your app's DNS record.
- [ ] Apply \`cloudflare-rate-limit.json\` and \`cloudflare-waf-custom.json\` (or \`cloudflare.tf\`), or run the patcher with \`--apply-cloudflare\`.
- [ ] SSL/TLS -> set mode to **Full (strict)** and enable **Always Use HTTPS**.
- [ ] Security -> Bots -> enable **Bot Fight Mode**.

## 4. Email anti-phishing (DNS)
- [ ] **SPF** TXT on your domain: \`v=spf1 include:<your-mail-provider> -all\`
- [ ] **DKIM**: enable in your mail provider and publish the key it gives you.
- [ ] **DMARC** TXT on \`_dmarc.yourdomain\`: \`v=DMARC1; p=quarantine; rua=mailto:you@yourdomain\` (move to \`p=reject\` after a few weeks).

## 5. Accounts
- [ ] Turn on MFA or passkeys on GitHub, Vercel, Supabase, your domain registrar and your email.
- [ ] Remember: phishing targets people. MFA + DNS hygiene protect you; app code alone cannot.
`;
}
