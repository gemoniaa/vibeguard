import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { createAccount } from "../../website/account.js";
import { SCREENS, screen, engine, page } from "../../website/sync.mjs";
import checkApi from "../../website/api/check.js";
import githubApi from "../../website/api/github.js";
import fixApi from "../../website/api/fix.js";
import protectApi from "../../website/api/protect.js";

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

test("website screens are complete (run: npm run build:web)", () => {
  const at = (name) => new URL(`../../website/${name}`, import.meta.url);
  const html = fs.readFileSync(at("index.html"), "utf8");
  if (!html.includes('id="root"')) { // the earlier screens are copies of the desktop app's
    for (const name of SCREENS) assert.equal(fs.readFileSync(at(name), "utf8"), screen(name), name);
    return;
  }
  const files = [...html.matchAll(/(?:src|href)="\.\/(app\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(files.length >= 2, "script and styles");
  for (const name of files) assert.ok(fs.existsSync(at(name)), name);
  assert.ok(html.indexOf("./web.js") < html.indexOf("./app/index"), "web.js loads first");
});

test("the new page keeps its files in app/ and loads web.js before the app", () => {
  const out = page('<link rel="icon" href="./favicon.svg" />\n<script type="module" crossorigin src="./index-a.js"></script>\n<link rel="stylesheet" crossorigin href="./index-a.css">');
  assert.match(out, /href="\.\/app\/favicon\.svg"/);
  assert.match(out, /href="\.\/app\/index-a\.css"/);
  assert.ok(out.indexOf('src="./web.js"') < out.indexOf('src="./app/index-a.js"'));
});

test("website check engine is the same as the desktop app's (run: node website/sync.mjs)", () => {
  const text = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8").replaceAll("\r\n", "\n");
  for (const name of engine()) assert.equal(text(`../../website/engine/${name}`), text(`../../${name}`), name);
});

test("website server does nothing without a signed-in person and our own page", async () => {
  for (const api of [checkApi, githubApi, fixApi, protectApi]) {
    for (const [method, headers, status] of [["GET", {}, 405], ["POST", {}, 405], ["POST", { "x-vibeguard": "1" }, 401]]) {
      let body = "";
      const res = { setHeader() {}, end(b) { body = b; }, writeHead() { assert.fail("started a check"); } };
      await api({ method, headers, body: { mode: "repo", repo: "a/b", action: "status" } }, res);
      assert.equal(res.statusCode, status, body);
    }
  }
});
