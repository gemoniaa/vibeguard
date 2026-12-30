import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("Fix my app on the sample app passes its safety tests", () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "demo-fix-"));
  const run = (...args) => spawnSync(process.execPath, args, { cwd: path.join(root, "patcher"), encoding: "utf8", timeout: 150000 });
  run(path.join(root, "auditor/src/index.js"), "--target", path.join(root, "demo-app"), "--out", path.join(data, "findings.json"));
  const fix = run(path.join(root, "patcher/src/index.js"), "--target", path.join(root, "demo-app"), "--data", data);
  assert.match(fix.stdout, /GATE: PASSED/, fix.stdout.slice(-1500) + fix.stderr.slice(-500));
});
