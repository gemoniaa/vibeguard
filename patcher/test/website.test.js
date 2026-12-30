import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { createAccount } from "../../website/account.js";
import { SCREENS, screen } from "../../website/sync.mjs";

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const reply = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });

test("website sign-in keeps the secret half in the browser and exchanges the code once", async () => {
  const store = memory(), sent = [];
  const account = createAccount({ store, fetchImpl: async (url, init) => { sent.push([url, init]); return reply({ user: { id: "u1" }, access_token: "a", refresh_token: "r", expires_in: 3600 }); } });
  const url = new URL(await account.loginUrl("google", "https://site.example/"));
  const verifier = store.getItem("vg-verifier");
  assert.equal(url.searchParams.get("code_challenge"), crypto.createHash("sha256").update(verifier).digest("base64url"));
  assert.ok(!url.href.includes(verifier));
  await account.finishLogin("code1");
  assert.equal(JSON.parse(sent[0][1].body).code_verifier, verifier);
  assert.ok(account.signedIn());
  await assert.rejects(account.finishLogin("code1"), /sign in again/);
});

test("website signs out when the server ends the session, not when offline", async () => {
  const store = memory();
  let status = 0;
  const account = createAccount({ store, fetchImpl: async () => { if (!status) throw new TypeError("offline"); return reply({}, false, status); } });
  store.setItem("vg-session", JSON.stringify({ id: "u1", refresh: "r", until: 0 }));
  await assert.rejects(account.pastChecks());
  assert.ok(account.signedIn());
  status = 401;
  await assert.rejects(account.pastChecks());
  assert.ok(!account.signedIn());
});

test("website never writes server data as HTML, and sends security headers", () => {
  const read = (name) => fs.readFileSync(new URL(`../../website/${name}`, import.meta.url), "utf8");
  assert.doesNotMatch(read("web.js"), /innerHTML|insertAdjacentHTML|document\.write/);
  const keys = JSON.parse(read("vercel.json")).headers[0].headers.map((h) => h.key);
  for (const key of ["Content-Security-Policy", "Strict-Transport-Security", "X-Content-Type-Options"]) assert.ok(keys.includes(key), key);
});

test("website screens are the same as the desktop app's (run: node website/sync.mjs)", () => {
  for (const name of SCREENS) assert.equal(fs.readFileSync(new URL(`../../website/${name}`, import.meta.url), "utf8"), screen(name), name);
});
