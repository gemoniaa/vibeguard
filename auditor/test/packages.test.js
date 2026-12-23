import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk } from "../src/util.js";
import { scanPyDeps, scanSupplyChain, pythonPackages } from "../src/scanners/deps.js";

function project(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-pkg-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return { root, files: walk(root) };
}

test("reads exact Python versions and reports the vulnerable one", async (t) => {
  const p = project(t, { "requirements.txt": "flask==0.12\nrequests[socks]==2.31.0\n", "poetry.lock": 'name = "jinja2"\r\nversion = "2.0"\r\n' });
  assert.deepStrictEqual(pythonPackages(p.root, p.files).map((x) => `${x.name}@${x.version}`), ["jinja2@2.0", "flask@0.12", "requests@2.31.0"]);
  const fake = async () => ({ ok: true, json: async () => ({ results: [{}, { vulns: [{ id: "GHSA-test" }] }, {}] }) });
  const r = await scanPyDeps(p.root, p.files, fake);
  assert.deepStrictEqual(r.findings.map((f) => [f.rule, f.line]), [["DEP-002", 1]]);
});

test("says clearly when the database cannot be reached", async (t) => {
  const p = project(t, { "requirements.txt": "flask==0.12\n" });
  const r = await scanPyDeps(p.root, p.files, async () => { throw new Error("offline"); });
  assert.match(r.notes[0], /NOT checked/);
});

test("flags loose Python versions and unlocked outside Actions only", (t) => {
  const p = project(t, {
    "requirements.txt": "flask\nrequests>=2\ndjango==5.1.0\n# comment\n-r other.txt\n",
    ".github/workflows/ci.yml": `steps:\n  - uses: actions/checkout@v4\n  - uses: someone/tool@v1\n  - uses: someone/tool@${"a".repeat(40)}\n`,
  });
  assert.deepStrictEqual(scanSupplyChain(p.root, p.files).map((f) => `${f.rule}:${f.line}`).sort(), ["ACT-001:3", "DEP-003:1", "DEP-003:2"]);
});
