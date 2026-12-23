import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { scanSemgrep } from "../src/scanners/semgrep.js";

const missing = spawnSync("semgrep", ["--version", "--disable-version-check"]).status !== 0;

test("follows user input through variables, and accepts safe code", { skip: missing && "semgrep not installed" }, (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-sem-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, "bad.js"), [
    "app.get('/a', (req, res) => {", "  const id = req.query.id;", "  const sql = 'select * from u where id=' + id;",
    "  db.query(sql);", "  const u = req.body.url;", "  fetch(u);", "  db.query('select 1 where id=$1', [id]);", "});",
  ].join("\n"));
  fs.writeFileSync(path.join(root, "bad.py"), "def f():\n    name = request.args.get('n')\n    cmd = 'ping ' + name\n    os.system(cmd)\n");
  const r = scanSemgrep(root, []);
  assert.deepStrictEqual(r.notes, []);
  assert.deepStrictEqual(r.findings.map((f) => `${f.file}:${f.line}:${f.rule}`).sort(), ["bad.js:4:SEM-001", "bad.js:6:SEM-003", "bad.py:4:SEM-002"]);
});
