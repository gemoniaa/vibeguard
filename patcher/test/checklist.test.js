import test from "node:test";
import assert from "node:assert";
import { AREAS, YOURS, state, prompt, guide } from "../../dashboard/public/checklist.js";

const items = AREAS.flatMap(([, list]) => list);

test("all 67 code items and 18 personal items are listed once", () => {
  assert.strictEqual(items.length, 67);
  assert.strictEqual(YOURS.length, 18);
  assert.strictEqual(new Set([...items, ...YOURS].map((i) => i.id)).size, 85);
});

test("an item without a check is never a pass, and prompts keep the safety rules", () => {
  const teams = items.find((i) => i.id === "3.5");
  assert.strictEqual(state(teams, []).key, "unchecked");
  const xss = items.find((i) => i.id === "5.2");
  assert.strictEqual(state(xss, [{ rule: "XSS-001" }]).key, "found");
  assert.match(prompt([teams, xss]), /change nothing[\s\S]*never write or show secret keys/);
});

test("every one of the 85 has a way forward", () => {
  for (const i of [...items, ...YOURS]) assert.ok(i.ask?.length > 20, i.id);
  assert.match(guide(YOURS[0]), /one small step at a time[\s\S]*Never ask me to paste/);
});

test("the master prompt holds all 85 and the found problems, without code snippets", async () => {
  const { master } = await import("../../dashboard/public/checklist.js");
  const text = master([{ rule: "XSS-001", title: "Bad HTML", file: "a.js", line: 3, snippet: "SECRETVALUE" }]);
  for (const i of [...items, ...YOURS]) assert.ok(text.includes(`- [ ] ${i.id} `), i.id);
  assert.match(text, /P1 Bad HTML \(a\.js, line 3\)/);
  assert.ok(!text.includes("SECRETVALUE"));
});

test("secrets, unsure HTML and files holding a secret are not counted as auto fixable", async () => {
  const { autoFixable } = await import("../../dashboard/public/checklist.js");
  const f = (rule, file) => ({ rule, file, line: 1 });
  const got = autoFixable([f("SECRET-001", "a.js"), f("INJ-001", "a.js"), f("XSS-003", "b.js"), f("AUTH-001", "b.js"), f("XSS-001", "c.js")]);
  assert.deepEqual(got.map((x) => x.file), ["c.js"]);
  // headers are fixed without AI, unless the project has its own vercel.json
  assert.equal(autoFixable([f("EDGE-001", "(hosting config)")], ["HTML"]).length, 1);
  assert.equal(autoFixable([f("EDGE-001", "vercel.json")], ["HTML"]).length, 0);
});

test("a big file is sent in parts and a busy AI is waited for", async () => {
  const { excerpt } = await import("../src/fix-any.js");
  const source = Array.from({ length: 5000 }, (_, i) => `const v${i + 1} = ${i};`).join("\n");
  const part = excerpt(source, [{ line: 10 }, { line: 4000 }]);
  assert.ok(part.includes("const v10 ") && part.includes("const v4000 ") && !part.includes("const v2000 ") && part.length < 12_001);

  const { chainGenerate, restAll } = await import("../src/chain.js");
  restAll();
  let calls = 0, waited = 0, clock = 0;
  const fetchImpl = async () => (++calls === 1 ? { ok: false, status: 429 } : { ok: true, json: async () => ({ choices: [{ message: { content: "[]" } }] }) });
  const chain = [{ name: "A", type: "openai", base: "http://x", model: "m", apiKey: "k" }];
  const r = await chainGenerate({ chain, system: "", build: () => "p", fetchImpl, now: () => clock, sleep: async (ms) => { waited += ms; clock += ms; } });
  assert.equal(r.name, "A");
  assert.equal(waited, 60_000);
  await assert.rejects(chainGenerate({ chain: [], system: "", build: () => "p" }), /No online AI/);
  restAll();
});

test("a used up limit is reported so the screen can offer more usage", async () => {
  const { chainGenerate, restAll } = await import("../src/chain.js");
  restAll();
  const chain = [{ name: "A", type: "openai", base: "http://x", model: "m", apiKey: "k" }];
  const ask = (status) => chainGenerate({ chain, system: "", build: () => "p", rounds: 1, fetchImpl: async () => ({ ok: false, status }) });
  await assert.rejects(ask(429), (e) => e.limit === true);
  restAll();
  await assert.rejects(ask(500), (e) => e.limit === false);
  restAll();
});

test("only projects with the protect file are listed, and an unreadable one is not called off", async () => {
  const { protectedList } = await import("../src/protect.js");
  const octokit = { request: async (route, { repo }) => {
    if (repo === "off") throw Object.assign(new Error("none"), { status: 404 });
    if (repo === "locked") throw Object.assign(new Error("no"), { status: 403 });
    return { data: {} };
  } };
  assert.deepEqual(await protectedList(octokit, ["me/on", "me/off", "me/locked"]), { on: ["me/on"], unknown: 1 });
});

test("every rule the scanner can raise belongs to a check, so a problem can never show as passed", async () => {
  const fs = await import("node:fs");
  const { AREAS } = await import("../../dashboard/public/checklist.js");
  const dir = new URL("../../auditor/src/", import.meta.url);
  const ids = new Set();
  for (const file of fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".js"))) {
    for (const m of fs.readFileSync(new URL(file.replaceAll("\\", "/"), dir), "utf8").matchAll(/["'`]([A-Z]+-\d{3})["'`]/g)) ids.add(m[1]);
  }
  const items = AREAS.flatMap(([, list]) => list).filter((i) => i.rules);
  assert.deepEqual([...ids].filter((id) => !items.some((i) => i.rules.test(id))), []);
});

test("the scorecard always adds up to 85 and never passes what did not run", async () => {
  const { tally } = await import("../../dashboard/public/checklist.js");
  const clean = tally([]);
  assert.equal(clean.total, 85);
  assert.equal(clean.failed.length, 0);
  const hit = tally([{ rule: "INJ-003" }]);
  assert.deepEqual(hit.failed.map((i) => i.id), ["4.1"]);
  assert.equal(hit.total, 85);
  assert.equal(tally([], { code: false }).passed.length, 0);
  const waiting = tally([], { history: false, packages: false }).unchecked.map((i) => i.id);
  for (const id of ["1.2", "7.5", "9.1"]) assert.ok(waiting.includes(id), id);
});

test("every prompt asks for one command and ends with running the test again", async () => {
  const list = await import("../../dashboard/public/checklist.js");
  const extra = await import("../../dashboard/public/hardening.js");
  const { buildPrompt, buildBatchPrompt } = await import("../src/fixmate.js");
  const finding = { rule: "XSS-001", severity: "HIGH", title: "t", file: "a.js", line: 1, fix: "f" };
  const all = [list.master([finding]), list.prompt([{ name: "n", ask: "a" }]), list.guide({ name: "n", ask: "a" }),
    extra.prompt(extra.ITEMS[0]), buildPrompt({ finding }), buildBatchPrompt({ findings: [finding] })];
  for (const text of all) {
    assert.match(text, /ONE PowerShell command block/);
    assert.match(text, /Now run the test again/);
    assert.match(text, /at most 6 short lines/);
  }
});

test("technical errors are shown in plain words, plain messages stay as they are", async () => {
  const { friendly } = await import("../../dashboard/public/friendly.js");
  for (const raw of ["git clone failed. Is Git installed and is the repo reachable?", "fetch failed", "getaddrinfo ENOTFOUND api.github.com",
    "account.accessToken is not a function", "EPERM: operation not permitted, unlink 'C:\\x\\y'", "Unexpected token < in JSON at position 0"]) {
    assert.doesNotMatch(friendly(raw), /git clone|ENOTFOUND|function|EPERM|JSON|fetch/i, raw);
  }
  for (const plain of ["Choose a folder first", "No code files were found in that folder"]) assert.equal(friendly(plain), plain);
});

test("copied error details never carry a key, and unknown errors are not blamed on the internet", async () => {
  const { friendly, details } = await import("../../dashboard/public/friendly.js");
  const key = ["ghp", "abcdefghijklmnop1234"].join("_");
  assert.ok(!details(`failed with ${key}`).includes(key));
  assert.doesNotMatch(friendly("x is not a function"), /internet/);
});

test("ordinary words are never mistaken for error codes", async () => {
  const { friendly } = await import("../../dashboard/public/friendly.js");
  for (const plain of ["Your GitHub sign-in has ended. Please sign in again.", "Enter a domain or URL", "You can change your username once in 14 days."]) {
    assert.equal(friendly(plain), plain);
  }
});
