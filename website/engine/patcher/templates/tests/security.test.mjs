// VibeGuard security regression suite.
// SEC:   must FAIL on vulnerable code and PASS after patching.
// SMOKE: normal user flows, must PASS before and after.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { db, resetDb, IDS } from "./mock-supabase.mjs";

const APP = process.env.VG_APP_ROOT;
const load = (rel) => import(pathToFileURL(path.join(APP, rel)).href);

function req(url, method, user, body, headers = {}) {
  return new Request("http://localhost" + url, {
    method,
    headers: {
      "content-type": "application/json",
      ...(user ? { authorization: `Bearer token-${user}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const checkout = async (user, body) => (await load("app/api/checkout/route.js")).POST(req("/api/checkout", "POST", user, body));

// ---------------- SECURITY ----------------

test("SEC: user cannot change their own role (mass assignment)", async () => {
  resetDb();
  const { PATCH } = await load("app/api/profile/route.js");
  const res = await PATCH(req("/api/profile", "PATCH", "alice", { full_name: "Alice 2", role: "admin" }));
  assert.ok([400, 403].includes(res.status), `expected 400/403, got ${res.status}`);
  assert.equal(db.profiles.find((p) => p.id === IDS.alice).role, "user");
});

test("SEC: user cannot read another user's invoice (IDOR)", async () => {
  resetDb();
  const { GET } = await load("app/api/invoices/[id]/route.js");
  const res = await GET(req(`/api/invoices/${IDS.invBob}`, "GET", "alice"), { params: { id: IDS.invBob } });
  assert.ok([403, 404].includes(res.status), `expected 403/404, got ${res.status}`);
  assert.ok(!JSON.stringify(await res.json()).includes("BOB SECRET"));
});

test("SEC: negative quantity is rejected", async () => {
  resetDb();
  const res = await checkout("alice", { productId: IDS.product, quantity: -1, price: 1900 });
  assert.equal(res.status, 400);
  assert.equal(db.orders.length, 0);
});

test("SEC: zero quantity is rejected", async () => {
  resetDb();
  const res = await checkout("alice", { productId: IDS.product, quantity: 0, price: 1900 });
  assert.equal(res.status, 400);
  assert.equal(db.orders.length, 0);
});

test("SEC: fractional quantity is rejected", async () => {
  resetDb();
  const res = await checkout("alice", { productId: IDS.product, quantity: 1.5, price: 1900 });
  assert.equal(res.status, 400);
});

test("SEC: client-sent price is ignored (server uses database price)", async () => {
  resetDb();
  await checkout("alice", { productId: IDS.product, quantity: 1, price: 1 });
  assert.ok(db.orders.every((o) => o.total_cents === 1900), `order total was ${db.orders[0]?.total_cents}`);
});

test("SEC: rate limiting blocks bursts on /api/checkout", async () => {
  const mod = await load("middleware.js").catch(() => null);
  assert.ok(mod && typeof mod.middleware === "function", "middleware.js with rate limiting is missing");
  const statuses = [];
  for (let i = 0; i < 15; i++) {
    const res = await mod.middleware(req("/api/checkout", "POST", null, undefined, { "x-forwarded-for": "9.9.9.9" }));
    statuses.push(res.status);
  }
  assert.notEqual(statuses[0], 429, "first request must not be blocked");
  assert.ok(statuses.includes(429), "burst was never rate limited");
});

test("SEC: security headers are configured", async () => {
  const mod = await load("next.config.mjs");
  const cfg = mod.default;
  assert.equal(typeof cfg.headers, "function", "next.config has no headers()");
  const keys = new Set((await cfg.headers()).flatMap((r) => r.headers.map((h) => h.key.toLowerCase())));
  for (const k of ["content-security-policy", "strict-transport-security", "x-frame-options", "x-content-type-options", "referrer-policy"]) {
    assert.ok(keys.has(k), `missing header ${k}`);
  }
});

test("SEC: no secret is exposed through a NEXT_PUBLIC_ variable", async () => {
  const bad = [];
  for (const f of fs.readdirSync(APP).filter((n) => n.startsWith(".env") && n !== ".env.local" && n !== ".env")) {
    for (const line of fs.readFileSync(path.join(APP, f), "utf8").split(/\r?\n/)) {
      if (/^\s*(NEXT_PUBLIC_|VITE_)\w*(SECRET|SERVICE_ROLE|PRIVATE|PASSWORD)\w*\s*=/i.test(line)) bad.push(`${f}: ${line.split("=")[0]}`);
    }
  }
  assert.deepEqual(bad, []);
});

// ---------------- NORMAL USER FLOWS ----------------

test("SMOKE: user can update their own name", async () => {
  resetDb();
  const { PATCH } = await load("app/api/profile/route.js");
  const res = await PATCH(req("/api/profile", "PATCH", "alice", { full_name: "Alice Updated" }));
  assert.equal(res.status, 200);
  assert.equal(db.profiles.find((p) => p.id === IDS.alice).full_name, "Alice Updated");
});

test("SMOKE: user can read their own invoice", async () => {
  resetDb();
  const { GET } = await load("app/api/invoices/[id]/route.js");
  const res = await GET(req(`/api/invoices/${IDS.invAlice}`, "GET", "alice"), { params: { id: IDS.invAlice } });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).customer_name, "Alice Customer");
});

test("SMOKE: valid checkout creates an order at the correct total", async () => {
  resetDb();
  const res = await checkout("alice", { productId: IDS.product, quantity: 2, price: 1900 });
  assert.equal(res.status, 200);
  assert.equal(db.orders[0].total_cents, 3800);
});

test("SMOKE: unauthenticated requests get 401", async () => {
  resetDb();
  const { PATCH } = await load("app/api/profile/route.js");
  assert.equal((await PATCH(req("/api/profile", "PATCH", null, { full_name: "x" }))).status, 401);
  assert.equal((await checkout(null, { productId: IDS.product, quantity: 1 })).status, 401);
});

test("SMOKE: normal traffic is not rate limited", async () => {
  const mod = await load("middleware.js").catch(() => null);
  if (!mod) return; // nothing to check before patching
  for (let i = 0; i < 3; i++) {
    const res = await mod.middleware(req("/api/checkout", "POST", null, undefined, { "x-forwarded-for": "8.8.8.8" }));
    assert.notEqual(res.status, 429);
  }
});
