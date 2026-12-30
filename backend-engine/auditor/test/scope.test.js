// Cases learned from scanning real test-automation repos.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk } from "../src/util.js";
import { scanEdge } from "../src/scanners/edge.js";
import { scanSecrets } from "../src/scanners/secrets.js";

function project(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-scope-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return root;
}
const headers = (root) => scanEdge(root, walk(root)).filter((f) => f.title.startsWith("Missing security header")).length;

test("no header warnings for a test-only project", (t) => {
  const root = project(t, { "package.json": '{"devDependencies":{"cypress":"1"}}', "cypress/e2e/a.cy.js": "it('x')", "target/report.html": "<p></p>" });
  assert.strictEqual(headers(root), 0);
});

test("header warnings stay for a real website", (t) => {
  assert.strictEqual(headers(project(t, { "index.html": "<p></p>" })), 5);
  assert.strictEqual(headers(project(t, { "package.json": '{"dependencies":{"express":"4"}}' })), 5);
});

test("password written in a config file is found and hidden", (t) => {
  const root = project(t, {
    "cypress.config.js": "env: {\n  password: 'S3cretPass!',\n  other: process.env.PASSWORD,\n  apiKey: 'your-key-here',\n}\n",
    "login.js": "const password = 'field-name';\n",
  });
  const found = scanSecrets(root, walk(root));
  assert.deepStrictEqual(found.map((f) => `${f.rule}:${f.file}:${f.line}`), ["SECRET-006:cypress.config.js:2"]);
  assert.doesNotMatch(found[0].snippet, /S3cret/);
});
