import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { coverage } from "../src/coverage.js";

function run(files, notes = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cov-"));
  const list = Object.entries(files).map(([name, text]) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
    return path.join(root, name);
  });
  return coverage(root, list, { deps: true, stack: { not_checked: [] }, notes, design: false });
}

test("nothing counts as checked when there is no code", () => {
  assert.equal(run({}).code, false);
  assert.equal(run({ "README.md": "hi" }).code, false);
});

test("packages count as checked only with a lock file that could be read", () => {
  const pkg = JSON.stringify({ dependencies: { lodash: "4.17.11" } });
  assert.equal(run({ "package.json": pkg }).packages, false);
  assert.equal(run({ "package.json": "{ broken" }).packages, false);
  assert.equal(run({ "package.json": pkg, "package-lock.json": "{}" }).packages, true);
  assert.equal(run({ "web/package.json": pkg, "package-lock.json": "{}" }).packages, true);
  assert.equal(run({ "requirements.txt": "flask>=2\n" }).packages, false);
  assert.equal(run({ "index.js": "" }, ["Dependencies NOT checked for x (npm audit unavailable)."]).packages, false);
});

test("old commits that were not downloaded are not counted as checked", () => {
  assert.equal(run({}, ["Old commits NOT checked (only the latest commit was downloaded)."]).history, false);
});

test("database rules that are not in the project do not count as checked", () => {
  const page = '<script>const url = "https://abc.supabase.co";</script>';
  assert.equal(run({ "index.html": page }).rules, false);
  assert.equal(run({ "index.html": page, "supabase/01.sql": "select 1;" }).rules, true);
  assert.equal(run({ "index.html": "<p>hi</p>" }).rules, true);
});

test("a public Supabase key is not called a secret, a service key is", async () => {
  const { parseGitleaks } = await import("../src/scanners/gitleaks.js");
  const token = (role) => ["eyJhbGciOiJIUzI1NiJ9", Buffer.from(JSON.stringify({ role })).toString("base64url"), "signature123"].join(".");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "anon-"));
  fs.writeFileSync(path.join(root, "a.html"), `const k = "${token("anon")}";\n`);
  fs.writeFileSync(path.join(root, "b.html"), `const k = "${token("service_role")}";\n`);
  const found = parseGitleaks(root, ["a.html", "b.html"].map((File) => ({ File, RuleID: "jwt", StartLine: 1 })));
  assert.deepEqual(found.map((f) => f.file), ["b.html"]);
});
