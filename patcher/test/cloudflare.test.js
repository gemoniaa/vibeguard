import test from "node:test";
import assert from "node:assert/strict";
import { previewCloudflare, applyPlan, removeVibeguard, fitRules } from "../src/cloudflare.js";
import { buildCloudflareRules } from "../src/hardening.js";

const zoneId = "a".repeat(32);

function fake({ plan = "free", rate = [], custom = [], getStatus = 200 } = {}) {
  const puts = [];
  const reply = (status, result) => ({ status, ok: status < 300, json: async () => ({ result, errors: [] }) });
  const fetchImpl = async (url, o) => {
    if (url.endsWith(`/zones/${zoneId}`)) return reply(200, { name: "x.dpdns.org", status: "active", plan: { legacy_id: plan } });
    const phase = url.includes("http_ratelimit") ? "rate" : "custom";
    if (o.method === "PUT") { puts.push({ phase, rules: JSON.parse(o.body).rules }); return reply(200, {}); }
    const rules = phase === "rate" ? rate : custom;
    return reply(getStatus === 200 && !rules.length ? 404 : getStatus, { rules });
  };
  return { fetchImpl, puts, cfg: { token: "t", zoneId, fetchImpl } };
}

test("Cloudflare plan: Free merges the rate limits into one rule that covers every path", () => {
  const rules = buildCloudflareRules().rateLimit.rules;
  const [one, ...rest] = fitRules(rules, 1);
  assert.equal(rest.length, 0);
  for (const p of ["/api/checkout", "/api/login", "/api/chat"]) assert.ok(one.expression.includes(p));
  assert.deepEqual(one.ratelimit.characteristics, ["cf.colo.id", "ip.src"]);
});

test("Cloudflare preview changes nothing; apply writes exactly the preview", async () => {
  const f = fake();
  const plan = await previewCloudflare(f.cfg);
  assert.equal(f.puts.length, 0);
  await applyPlan({ ...f.cfg, plan });
  assert.deepEqual(f.puts.map((p) => [p.phase, p.rules.length]), [["rate", 1], ["custom", 1]]);
});

test("Cloudflare: never overwrites your own rule when the Free quota is used", async () => {
  const f = fake({ rate: [{ id: "u1", description: "mine", version: "2", last_updated: "x" }] });
  const plan = await previewCloudflare(f.cfg);
  assert.match(plan.phases[0].blocked, /already use 1/);
  await applyPlan({ ...f.cfg, plan });
  assert.deepEqual(f.puts.map((p) => p.phase), ["custom"]);
});

test("Cloudflare: remove deletes only VibeGuard rules and keeps yours", async () => {
  const f = fake({ custom: [{ id: "u1", description: "mine", version: "2" }, { id: "v1", description: "VibeGuard: old" }] });
  await removeVibeguard(f.cfg);
  assert.deepEqual(f.puts, [{ phase: "custom", rules: [{ id: "u1", description: "mine" }] }]);
});

test("Cloudflare: a refused read stops everything, with a helpful message", async () => {
  const f = fake({ getStatus: 403 });
  await assert.rejects(() => previewCloudflare(f.cfg), /Zone > WAF > Edit/);
  assert.equal(f.puts.length, 0);
  await assert.rejects(() => previewCloudflare({ token: "t", zoneId: "bad" }), /32 letters/);
});
