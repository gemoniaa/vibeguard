import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk } from "../src/util.js";
import { scanOps } from "../src/scanners/ops.js";

function scan(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-ops-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
  return scanOps(root, walk(root)).map((f) => f.rule).sort();
}

test("flags package, logging and AI problems", (t) => {
  assert.deepStrictEqual(scan(t, {
    "package.json": '{"dependencies":{"left-pad":"latest"}}',
    "api.js": 'app.post("/chat", async (req, res) => { console.log(req.body); const r = await ai.chat.completions.create({}); });\n',
  }), ["AI-005", "AI-006", "DEP-004", "DEP-005", "LOG-004"]);
});

test("accepts safe versions", (t) => {
  assert.deepStrictEqual(scan(t, {
    "package.json": '{"dependencies":{"left-pad":"^1.3.0"}}',
    "package-lock.json": "{}",
    "api.js": 'app.post("/chat", requireAuth, async (req, res) => { try { console.log(req.user.id); await ai.chat.completions.create({}); } catch {} });\n',
  }), []);
});
