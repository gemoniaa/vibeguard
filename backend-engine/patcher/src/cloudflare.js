// Plan-aware Cloudflare preview / apply / remove. Never prints or returns the token.
import crypto from "node:crypto";
import { buildCloudflareRules } from "./hardening.js";

const MARK = "VibeGuard:";
const API = () => (process.env.CLOUDFLARE_API_BASE || "https://api.cloudflare.com/client/v4").replace(/\/$/, "");
const LIMITS = { free: { rate: 1, custom: 5 }, pro: { rate: 2, custom: 20 }, business: { rate: 5, custom: 100 }, enterprise: { rate: 100, custom: 1000 } };
const ours = (r) => String(r.description || "").startsWith(MARK);

async function call({ token, path, method = "GET", body, fetchImpl }) {
  let res;
  try {
    res = await fetchImpl(`${API()}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) { throw new Error(`Could not reach Cloudflare (${e.cause?.code || e.message})`); }
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, result: json.result, error: (json.errors || []).map((e) => e.message).join("; ").slice(0, 300) };
}

function explain(r, what) {
  if (r.status === 401 || r.status === 403) return new Error(`Cloudflare refused (${r.status}) while ${what}. The token needs Zone > Zone > Read and Zone > WAF > Edit for this domain.`);
  return new Error(`Cloudflare error (${r.status}) while ${what}: ${r.error || "no details"}`);
}

/** Free plans get ONE rate-limit rule, so the path groups are merged into one. */
export function fitRules(rules, max) {
  if (rules.length <= max) return rules;
  if (max < 1) return [];
  const head = rules.slice(0, max - 1);
  const tail = rules.slice(max - 1);
  return [...head, { ...tail[0], description: `${MARK} rate limit sensitive endpoints`, expression: tail.map((r) => r.expression).join(" or ") }];
}

/** Read-only: shows exactly what apply would do. */
export async function previewCloudflare({ token, zoneId, fetchImpl = fetch }) {
  if (!token || !zoneId) throw new Error("Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID in the root .env file");
  if (!/^[a-f0-9]{32}$/i.test(zoneId)) throw new Error("CLOUDFLARE_ZONE_ID should be 32 letters and numbers (copy it from the domain's Overview page)");
  const z = await call({ token, path: `/zones/${zoneId}`, fetchImpl });
  if (!z.ok) throw explain(z, "reading the domain");
  const planId = z.result.plan?.legacy_id || "free";
  const limit = LIMITS[planId] || LIMITS.free;
  const cf = buildCloudflareRules();
  const phases = [];
  for (const [rs, max, label] of [[cf.rateLimit, limit.rate, "Rate limiting"], [cf.custom, limit.custom, "Custom WAF"]]) {
    const g = await call({ token, path: `/zones/${zoneId}/rulesets/phases/${rs.phase}/entrypoint`, fetchImpl });
    if (!g.ok && g.status !== 404) throw explain(g, `reading ${label} rules`); // never overwrite what we could not read
    const existing = g.ok ? g.result?.rules || [] : [];
    const keep = existing.filter((r) => !ours(r));
    const room = Math.max(0, max - keep.length);
    const add = fitRules(rs.rules, room);
    phases.push({
      phase: rs.phase, label, keep, add, replaced: existing.length - keep.length, max,
      blocked: room === 0 ? `Your plan allows ${max} rule(s) here and you already use ${keep.length}. Nothing will be changed.` : null,
    });
  }
  const id = crypto.createHash("sha256").update(JSON.stringify(phases.map((p) => [p.phase, p.keep.map((r) => r.id || r.description), p.add]))).digest("hex").slice(0, 16);
  return { zone: z.result.name, status: z.result.status, plan: planId, phases, id };
}

// read-only fields Cloudflare returns but does not accept back
const clean = ({ version, last_updated, categories, ...r }) => r;

async function put({ token, zoneId, phase, rules, fetchImpl }) {
  const r = await call({ token, path: `/zones/${zoneId}/rulesets/phases/${phase}/entrypoint`, method: "PUT", body: { rules }, fetchImpl });
  if (!r.ok) throw explain(r, "saving rules");
}

export async function applyPlan({ token, zoneId, plan, fetchImpl = fetch }) {
  const lines = [];
  for (const p of plan.phases) {
    if (p.blocked || !p.add.length) { lines.push(`${p.label}: skipped. ${p.blocked || "Nothing to add."}`); continue; }
    await put({ token, zoneId, phase: p.phase, rules: [...p.keep.map(clean), ...p.add], fetchImpl });
    lines.push(`${p.label}: added ${p.add.length} VibeGuard rule(s), kept ${p.keep.length} of your own`);
  }
  return lines;
}

/** Undo: removes only the rules VibeGuard added. */
export async function removeVibeguard({ token, zoneId, fetchImpl = fetch }) {
  const plan = await previewCloudflare({ token, zoneId, fetchImpl });
  const lines = [];
  for (const p of plan.phases) {
    if (!p.replaced) { lines.push(`${p.label}: nothing of ours to remove`); continue; }
    await put({ token, zoneId, phase: p.phase, rules: p.keep.map(clean), fetchImpl });
    lines.push(`${p.label}: removed ${p.replaced} VibeGuard rule(s), kept ${p.keep.length} of your own`);
  }
  return lines;
}

export function describePlan(plan) {
  const out = [`Domain: ${plan.zone}   status: ${plan.status}   plan: ${plan.plan}`];
  if (plan.status !== "active") out.push("Note: the domain is not Active yet, so rules will not affect traffic until it is.");
  for (const p of plan.phases) {
    out.push(`${p.label}: keep ${p.keep.length} of yours, replace ${p.replaced} old VibeGuard, add ${p.blocked ? 0 : p.add.length}`);
    if (p.blocked) out.push(`  ${p.blocked}`);
    else p.add.forEach((r) => out.push(`  + ${r.description}${r.ratelimit ? ` (${r.ratelimit.requests_per_period} requests per ${r.ratelimit.period}s per IP)` : ""}`));
  }
  return out;
}
