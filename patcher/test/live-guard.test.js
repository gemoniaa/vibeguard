import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { watchFolder } from "../src/live-guard.js";

// built from two parts so this file holds no key-shaped text
const KEY = "AKIA" + "ABCDEFGHIJKLMNOP";

test("Live Guard reports only new serious problems, once", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-"));
  const file = path.join(dir, "app.js");
  fs.writeFileSync(file, "eval(userText);\n");
  const seen = [];
  const guard = watchFolder(dir, (f) => seen.push(...f), { wait: 100 });
  t.after(() => { guard.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const save = async (name, body) => { fs.writeFileSync(path.join(dir, name), body); await new Promise((r) => setTimeout(r, 600)); };

  await save("app.js", "eval(userText);\nconst a = 1;\n");
  assert.strictEqual(seen.length, 0, "an old problem stays quiet");
  await save(".env", `K=${KEY}\n`);
  assert.strictEqual(seen.length, 0, ".env is the right place for keys");
  await save("app.js", `eval(userText);\nconst a = "${KEY}";\n`);
  assert.ok(seen.some((f) => f.rule.startsWith("SECRET")), "a new key is reported");
  const n = seen.length;
  await save("app.js", `eval(userText);\nconst a = "${KEY}";\nconst b = 2;\n`);
  assert.strictEqual(seen.length, n, "the same key is not reported again");
});
