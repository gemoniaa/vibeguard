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
