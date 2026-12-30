import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { addScan, readHistory, reportHtml } from "../../dashboard/history.js";

const scan = (findings) => ({ findings, summary: { total: findings.length, CRITICAL: 0 }, areas: [] });
const f = (title) => ({ rule: "X-1", severity: "HIGH", title, file: "a.js", line: 1, snippet: "const key = 'topsecret'" });

test("history compares with the last check and never keeps code", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "vg-")), "history.json");
  addScan(file, "me/app", scan([f("one"), f("two")]));
  const second = addScan(file, "me/app", scan([f("two"), f("three")]));
  assert.deepEqual([second.gone, second.fresh], [1, 1]);
  assert.equal(readHistory(file).length, 2);
  assert.equal(fs.readFileSync(file, "utf8").includes("topsecret"), false);
});

test("the report escapes text from the project", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "vg-")), "history.json");
  const entry = addScan(file, "<script>x</script>", scan([f("<img onerror=1>")]));
  const html = reportHtml(entry);
  assert.equal(/<script>|<img/.test(html), false);
});

test("one prompt covers every remaining problem and hides secrets", async () => {
  const { buildBatchPrompt } = await import("../src/fixmate.js");
  const text = buildBatchPrompt({ findings: [{ rule: "SECRET-001", title: "password = 'hunter2hunter2'", file: "a.js", line: 3, fix: "Move it." }, { rule: "X-1", title: "two", file: "b.js", line: 1, fix: "Fix it." }] });
  assert.match(text, /these 2 security problems/);
  assert.match(text, /2\. two/);
  assert.equal(text.includes("hunter2"), false);
});

test("tests still run inside the desktop app, and keys stay hidden from them", async () => {
  const { safeEnv } = await import("../src/verify.js");
  process.env.ELECTRON_RUN_AS_NODE = "1";
  process.env.GEMINI_API_KEY ||= "placeholder";
  assert.equal(safeEnv().ELECTRON_RUN_AS_NODE, "1");
  assert.equal(safeEnv().GEMINI_API_KEY, undefined);
  delete process.env.ELECTRON_RUN_AS_NODE;
});

test("a key that cannot write is reported in plain words, before the AI runs", async () => {
  const { assertCanWrite } = await import("../src/secure.js");
  const octokit = { git: { createBlob: async () => { throw new Error("Resource not accessible by personal access token - https://docs.github.com/x"); } } };
  await assert.rejects(assertCanWrite(octokit, "me", "app"), /cannot change it/);
});
