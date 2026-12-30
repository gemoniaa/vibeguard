import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { generateRlsMigration } from "../src/sqlgen.js";
import { geminiGenerate, stripFences } from "../src/gemini.js";
import { openPullRequest } from "../src/pr.js";
import { applyCloudflare, buildCloudflareRules } from "../src/hardening.js";
import { walk } from "../../auditor/src/util.js";
import { scanRls } from "../../auditor/src/scanners/rls.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const demoSql = fs.readFileSync(path.resolve(here, "../../demo-app/supabase/01_initial.sql"), "utf8");

test("SQL generator: generated RLS leaves zero RLS findings", () => {
  const gen = generateRlsMigration([demoSql]);
  assert.deepEqual(gen.tables.sort(), ["invoices", "orders", "products", "profiles"]);
  assert.match(gen.sql, /grant update \(full_name\) on public\.profiles/);
  assert.doesNotMatch(gen.sql, /grant update[^;]*role/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-"));
  fs.writeFileSync(path.join(dir, "01.sql"), demoSql);
  fs.writeFileSync(path.join(dir, "02.sql"), gen.sql);
  assert.deepEqual(scanRls(dir, walk(dir)), []);
});

test("SQL generator: is idempotent once RLS is enabled", () => {
  const gen = generateRlsMigration([demoSql]);
  assert.equal(generateRlsMigration([demoSql, gen.sql]), null);
});

test("Gemini: strips markdown fences", () => {
  assert.equal(stripFences("```js\nconst a = 1;\n```"), "const a = 1;\n");
});

test("Gemini: sends key as header and parses the response", async () => {
  let seen;
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen = { url: req.url, key: req.headers["x-goog-api-key"], body: JSON.parse(body) };
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: "```js\nexport async function GET() {}\n```" }] } }] }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const out = await geminiGenerate({ apiKey: "k-test", model: "m1", system: "sys", prompt: "p", base });
  server.close();
  assert.equal(out, "export async function GET() {}\n");
  assert.equal(seen.key, "k-test");
  assert.match(seen.url, /\/v1beta\/models\/m1:generateContent$/);
  assert.equal(seen.body.systemInstruction.parts[0].text, "sys");
});

test("Gemini: surfaces API errors", async () => {
  const fetchImpl = async () => ({ ok: false, status: 403, text: async () => "denied" });
  await assert.rejects(geminiGenerate({ apiKey: "k", model: "m", system: "s", prompt: "p", fetchImpl }), /403/);
});

test("PR engine: branch, commit and PR are created in order", async () => {
  const calls = [];
  const rec = (name, ret) => async (a) => (calls.push([name, a]), { data: ret });
  const octokit = { rest: {
    repos: { get: rec("repo", { default_branch: "main" }) },
    git: {
      getRef: rec("getRef", { object: { sha: "base1" } }),
      getCommit: rec("getCommit", { tree: { sha: "tree0" } }),
      createTree: rec("createTree", { sha: "tree1" }),
      createCommit: rec("createCommit", { sha: "commit1" }),
      createRef: rec("createRef", {}),
    },
    pulls: { create: rec("pr", { html_url: "https://github.com/o/r/pull/1" }) },
  } };
  const r = await openPullRequest({ octokit, owner: "o", repo: "r", files: [{ path: "a.js", content: "x" }], title: "t", body: "b" });
  assert.equal(r.url, "https://github.com/o/r/pull/1");
  assert.deepEqual(calls.map((c) => c[0]), ["repo", "getRef", "getCommit", "createTree", "createCommit", "createRef", "pr"]);
  assert.equal(calls[3][1].base_tree, "tree0");
  assert.equal(calls[6][1].base, "main");
});

test("Cloudflare: keeps user rules, replaces only VibeGuard rules", async () => {
  let put;
  const fetchImpl = async (url, opts = {}) => {
    if (opts.method === "PUT") { put = JSON.parse(opts.body); return { ok: true }; }
    return { ok: true, status: 200, json: async () => ({ result: { rules: [{ description: "my own rule" }, { description: "VibeGuard: old" }] } }) };
  };
  const rs = buildCloudflareRules().rateLimit;
  const r = await applyCloudflare({ token: "t", zoneId: "z", ruleset: rs, fetchImpl });
  assert.equal(r.kept, 1);
  assert.equal(put.rules[0].description, "my own rule");
  assert.ok(!put.rules.some((x) => x.description === "VibeGuard: old"));
  assert.equal(put.rules.length, 1 + rs.rules.length);
});
