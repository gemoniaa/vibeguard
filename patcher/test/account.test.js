import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.VIBEGUARD_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "vg-acc-"));
const account = await import("../src/account.js");
const reply = (data, ok = true, status = 200) => ({ ok, status, json: async () => data });

test("sign in keeps the secret half at home, then saves a username", async () => {
  assert.throws(() => account.loginUrl("facebook", "x"), /Google or GitHub/);
  const url = new URL(account.loginUrl("google", "http://127.0.0.1:1/account/callback"));
  let sent;
  await account.finishLogin("abc", async (u, o) => { sent = JSON.parse(o.body); return reply({ access_token: "A", refresh_token: "REFRESH", expires_in: 3600, user: { id: "u1", email: "a@b.c" } }); });
  assert.equal(crypto.createHash("sha256").update(sent.code_verifier).digest("base64url"), url.searchParams.get("code_challenge"));
  assert.ok(!url.href.includes(sent.code_verifier));
  await assert.rejects(account.finishLogin("abc"), /again/);
  assert.equal((await account.status(async () => reply([]))).username, "");
  await assert.rejects(account.setUsername("a b"), /3 to 20/);
  await assert.rejects(account.setUsername("taken", async (u) => u.includes("free_usernames") ? reply(["taken_42"]) : reply({ code: "23505" }, false, 409)),
    (e) => /taken/.test(e.message) && e.suggestions[0] === "taken_42");
  const sentNow = [];
  await account.setUsername("Piyush_1", async (u, o) => { sentNow.push([o.method, JSON.parse(o.body)]); return reply(o.method === "PATCH" ? [] : [{}]); });
  assert.deepEqual(sentNow, [["PATCH", { username: "piyush_1" }], ["POST", { id: "u1", username: "piyush_1" }]]);
  assert.deepEqual(account.claim("u1"), { changed: true, other: false });
  assert.deepEqual(account.claim("u1"), { changed: false, other: false });
  assert.deepEqual(account.claim("u2"), { changed: true, other: true });
  assert.equal((await account.checkUsername("free_one", async () => reply(["free_one"]))).free, true);
  const taken = await account.checkUsername("Nandi", async (u, o) => reply(JSON.parse(o.body).p_names.length === 1 ? [] : ["nandi_dev"]));
  assert.deepEqual([taken.free, taken.suggestions], [false, ["nandi_dev"]]);
  assert.equal((await account.checkUsername("a b")).free, false);
  await assert.rejects(account.setUsername("again", async () => reply({ code: "P0001" }, false, 400)), /14 days/);
  const fresh = await account.status(async () => reply([{ username: "piyush_1", username_changed_at: new Date().toISOString() }]));
  assert.ok(fresh.changeAfter);
  account.logout();
  assert.equal((await account.status()).signedIn, false);
});

test("the GitHub connection follows the account", async () => {
  await (async () => { account.loginUrl("google", "x"); await account.finishLogin("c", async () => reply({ access_token: "A", refresh_token: "R", expires_in: 3600, user: { id: "u9", email: "a@b.c" } })); })();
  account.claim("u9");
  let remote = null;
  const did = [];
  const session = { adopt: async (t) => did.push(`adopt ${t}`), logout: () => did.push("logout") };
  const fetchImpl = async (u, o) => {
    if (o.method === "PUT") remote = { login: "me", token: JSON.parse(o.body).token };
    return reply({ link: remote });
  };
  const sync = (local) => account.syncGithub({ local, session, fetchImpl });
  await sync("tokenA"); // connected here: goes up
  assert.equal(remote.token, "tokenA");
  await sync(""); // a new device: comes down
  remote = { login: "other", token: "tokenB" };
  await sync("tokenA"); // changed elsewhere
  remote = null;
  await sync("tokenB"); // disconnected elsewhere
  assert.deepEqual(did, ["adopt tokenA", "adopt tokenB", "logout"]);
  assert.equal(remote, null);
});

test("the shared AI is asked in the account's name", async () => {
  const { buildChain, chainGenerate, restAll } = await import("../src/chain.js");
  restAll();
  const chain = buildChain({ VIBEGUARD_ACCOUNT_TOKEN: "pass" });
  assert.deepEqual(chain.map((p) => p.type), ["server"]);
  const before = process.env.VIBEGUARD_ACCOUNT_TOKEN;
  process.env.VIBEGUARD_ACCOUNT_TOKEN = "pass";
  let headers;
  await chainGenerate({ chain, system: "", build: () => "File: a", fetchImpl: async (u, o) => { headers = o.headers; return reply({ text: "[]" }); } });
  assert.equal(headers["x-vibeguard-token"], "pass");
  if (before === undefined) delete process.env.VIBEGUARD_ACCOUNT_TOKEN; else process.env.VIBEGUARD_ACCOUNT_TOKEN = before;
  restAll();
});

test("a GitHub used by another account is not taken without a yes", async () => {
  const did = [];
  const session = { adopt: async () => did.push("adopt"), logout: () => did.push("logout") };
  const fetchImpl = async (u, o) => {
    if (o.method === "PUT") return JSON.parse(o.body).move ? reply({ ok: true }) : reply({ error: "in_use" }, false, 409);
    return reply({ link: null });
  };
  assert.deepEqual(await account.syncGithub({ local: "tokenZ", session, fetchImpl }), { conflict: true });
  await account.moveGithub({ token: "tokenZ", name: "me", session, fetchImpl });
  assert.deepEqual(did, ["logout", "adopt"]);
  assert.ok(account.isSynced("tokenZ"));
});

test("every account function the dashboard server calls exists", async () => {
  const fs = await import("node:fs");
  const account = await import("../src/account.js");
  const server = fs.readFileSync(new URL("../../dashboard/server.js", import.meta.url), "utf8");
  const used = [...new Set([...server.matchAll(/(?<![\w./])account\.(\w+)/g)].map((m) => m[1]))];
  assert.deepEqual(used.filter((name) => !(name in account)), []);
});

test("the server's live lines name each AI as it is asked", async () => {
  const { chainGenerate, restAll } = await import("../src/chain.js");
  restAll();
  const lines = ['{"trying":"Gemini Flash (a)"}', '{"failed":"Gemini Flash (a)"}', '{"trying":"Qwen on Groq (b)"}', '{"text":"[1]","ai":"Qwen on Groq (b)"}'];
  const body = lines.join("\n") + "\n";
  const fetchImpl = async () => new Response(new ReadableStream({ start(c) { for (let i = 0; i < body.length; i += 7) c.enqueue(new TextEncoder().encode(body.slice(i, i + 7))); c.close(); } }), { headers: { "content-type": "application/x-ndjson" } });
  const asked = [];
  const answer = await chainGenerate({ chain: [{ name: "VibeGuard AI", type: "server", model: "shared", url: "http://x" }], system: "", build: () => "File: a", fetchImpl, asking: (n) => asked.push(n) });
  assert.deepEqual(asked, ["Gemini Flash (a)", "Qwen on Groq (b)"]);
  assert.equal(answer.name, "Qwen on Groq (b)"); // named once per try
  assert.equal(answer.reply.trim(), "[1]");
});

test("past checks stay local when signed out", async () => {
  const account = await import("../src/account.js");
  account.logout();
  const local = [{ id: "a", total: 1 }];
  assert.deepEqual(await account.syncChecks(local, () => { throw new Error("no network"); }), local);
});

test("signing in with GitHub also connects it, and connecting never switches the account", async () => {
  const url = new URL(account.loginUrl("github", "http://127.0.0.1:1/account/callback"));
  assert.equal(url.searchParams.get("scopes"), "repo workflow");
  const session = (id) => async () => reply({ access_token: "A", refresh_token: "R", expires_in: 3600, provider_token: "gho_x", user: { id, email: "a@b.c" } });
  assert.deepEqual(await account.finishLogin("c", session("u1")), { github: "gho_x" });
  const linked = await account.connectUrl("http://x/cb", async (u) => reply(u.includes("identities/authorize") ? { url: "https://github.com/login/oauth/authorize?x" } : { identities: [{ provider: "google" }] }));
  assert.equal(linked, "https://github.com/login/oauth/authorize?x");
  await account.finishLogin("c", session("someone-else"));
  assert.equal(account.currentId(), "u1");
  // a GitHub owned by another account is asked for without linking
  const plain = await account.connectUrl("http://x/cb", async () => reply({ identities: [{ provider: "google" }] }), true);
  assert.match(plain, /\/auth\/v1\/authorize\?provider=github/);
  account.loginUrl("google", "x");
  assert.deepEqual(await account.finishLogin("c", session("u1")), { github: "" });
  account.logout();
});
