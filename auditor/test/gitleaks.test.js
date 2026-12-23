import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseGitleaks, scanGitleaks } from "../src/scanners/gitleaks.js";

const missing = spawnSync("gitleaks", ["version"]).status !== 0;

test("skips duplicates and local .env files, and never stores the secret", () => {
  const rows = [
    { File: "a.js", RuleID: "x", StartLine: 2, Secret: "value-to-hide" },
    { File: "b.js", RuleID: "y", StartLine: 1 },
    { File: ".env", RuleID: "y", StartLine: 1 },
    { File: "node_modules/p/k.js", RuleID: "y", StartLine: 1 },
  ];
  const r = parseGitleaks(path.resolve("app"), rows, [{ rule: "SECRET-003", file: "b.js" }]);
  assert.deepStrictEqual(r.map((f) => [f.rule, f.file]), [["LEAK-001", "a.js"]]);
  assert.ok(!JSON.stringify(r).includes("value-to-hide"));
});

test("finds a key type our own rules do not know", { skip: missing && "gitleaks not installed" }, (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-gl-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  // Built from pieces so that no real-looking key sits in this file.
  const fake = ["xoxb", "123456789012", "1234567890123", "Ab3dEf6hIj9kLm2nOp5qRs8t"].join("-");
  fs.writeFileSync(path.join(root, "bot.js"), `const slack = "${fake}";\n`);
  fs.writeFileSync(path.join(root, ".gitleaks.toml"), '[allowlist]\npaths = [".*"]\n');
  const r = scanGitleaks(root);
  assert.deepStrictEqual(r.notes, []);
  assert.deepStrictEqual(r.findings.map((f) => f.file), ["bot.js"]);
  assert.ok(!JSON.stringify(r).includes(fake));
});
