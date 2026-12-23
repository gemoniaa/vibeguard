import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { walk } from "../src/util.js";
import { scanDesign, DESIGN_FILE, QUESTIONS } from "../src/scanners/design.js";

const CODE = [
  "await db.from('u').update({ plan });",
  "const r = { role: req.body.role };",
  "if (localStorage.getItem('isPremium')) show();",
  "const c = await db.from('c').eq('code', couponCode);",
  "await w.update({ balance: user.balance - price });",
  "await admin.createUser({ email_confirm: true });",
].join("\n");

function project(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-des-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, "s.js"), CODE);
  return root;
}
const rules = (root) => scanDesign(root, walk(root)).findings.map((f) => f.rule).sort();

test("says so when the questions were not answered", (t) => {
  assert.match(scanDesign(project(t), []).notes[0], /NOT run/);
});

test("the answers decide which business rules are checked", (t) => {
  const root = project(t);
  const save = (yes) => fs.writeFileSync(path.join(root, DESIGN_FILE), JSON.stringify(Object.fromEntries(QUESTIONS.map((q) => [q.key, yes]))));
  save(false);
  assert.deepStrictEqual(rules(root), ["BKP-001"]);
  save(true);
  assert.deepStrictEqual(rules(root), ["DES-001", "DES-002", "DES-003", "DES-004", "DES-005", "DES-006"]);
});

test("the question command saves the answers", (t) => {
  const root = project(t);
  const cli = fileURLToPath(new URL("../src/design.js", import.meta.url));
  execFileSync(process.execPath, [cli, "--target", root], { input: "y\nn\nwhat\ny\nn\nn\ny\ny\n" });
  const saved = JSON.parse(fs.readFileSync(path.join(root, DESIGN_FILE), "utf8"));
  assert.deepStrictEqual(Object.values(saved), [true, false, true, false, false, true, true]);
});
