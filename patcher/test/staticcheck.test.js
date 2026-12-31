import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { newProblems, projectProblems } from "../src/static-check.js";
import { buildCheck } from "../src/build-check.js";

// the real mistake this stops: a helper defined inside one function and called from another
const page = (body) => `<button onclick="hello()">x</button><script>${body}</script>`;
const good = page("function esc(s) { return s } function hello() { alert(esc('a')) }");
const bad = page("function other() { function esc(s) { return s } } function hello() { alert(esc('a')) }");

test("a helper out of reach is a new problem, a helper in reach is not", () => {
  const before = page("function hello() { alert('a') }");
  assert.deepStrictEqual(newProblems("a.html", before, good), []);
  assert.deepStrictEqual(newProblems("a.html", before, bad), ["esc is not defined"]);
  assert.deepStrictEqual(newProblems("a.html", before, page("function renamed() {}")), ["hello is not defined"]);
  assert.deepStrictEqual(newProblems("a.js", "const a = 1;", "const a = ;"), ["does not parse"]);
  assert.deepStrictEqual(newProblems("a.js", "const a = <b/>;", "const a = <c/>;"), []);
});

test("a site without a build step is tested against itself before the fix", (t) => {
  const make = (html) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-static-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.writeFileSync(path.join(dir, "index.html"), html);
    return dir;
  };
  const before = make(page("function hello() { supabase.from('x') }"));
  assert.strictEqual(buildCheck(make(good), () => {}, before), "pass");
  assert.strictEqual(buildCheck(make(bad), () => {}, before), "fail");
  assert.strictEqual(buildCheck(make(good), () => {}), "none");
  assert.strictEqual(projectProblems(make(good)).size, 0);
});
