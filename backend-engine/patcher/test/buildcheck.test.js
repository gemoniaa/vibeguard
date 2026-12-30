import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildCheck, verdict } from "../src/build-check.js";

function app(t, pkg) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-build-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
  return dir;
}

test("build check: pass, fail, nothing to run, and no secrets reach the app", (t) => {
  process.env.FAKE_API_KEY = "hidden";
  t.after(() => delete process.env.FAKE_API_KEY);
  const quiet = () => {};
  assert.strictEqual(buildCheck(app(t, { scripts: { build: "node -e \"process.exit(process.env.FAKE_API_KEY ? 1 : 0)\"" } }), quiet), "pass");
  assert.strictEqual(buildCheck(app(t, { scripts: { test: "node -e \"process.exit(1)\"" } }), quiet), "fail");
  assert.strictEqual(buildCheck(app(t, {}), quiet), "none");
});

test("verdict blames the fix only when the app built before it", () => {
  assert.match(verdict("pass", "fail"), /Do not merge/);
  assert.match(verdict("fail", "fail"), /BEFORE/);
  assert.match(verdict("pass", "pass"), /still builds/);
});

test("stand-in settings come from .env.example, never real values", async (t) => {
  const { placeholders } = await import("../src/build-check.js");
  const dir = app(t, {});
  fs.writeFileSync(path.join(dir, ".env.example"), "SUPABASE_URL=\nAPI_KEY=abc\n# NOTE=x\n");
  assert.deepStrictEqual(placeholders(dir), { SUPABASE_URL: "https://placeholder.invalid", API_KEY: "placeholder-value" });
});
