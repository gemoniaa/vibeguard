import test from "node:test";
import assert from "node:assert/strict";
import { buildPrFiles } from "../src/fixers.js";

const changes = [{ path: "package.json", after: "{}" }];

test("PR files: the test harness that CI runs is always included", () => {
  for (const [appDir, prefix] of [[".", ""], ["demo-app", "demo-app/"]]) {
    const paths = buildPrFiles({ changes, appDir }).map((f) => f.path);
    for (const n of ["run.mjs", "security.test.mjs", "register.mjs", "hooks.mjs", "mock-supabase.mjs", "next-server-stub.mjs"])
      assert.ok(paths.includes(`${prefix}vibeguard-tests/${n}`), `${n} missing for ${appDir}`);
    assert.ok(paths.includes(".github/workflows/vibeguard-ci.yml"));
    assert.ok(paths.includes(`${prefix}package.json`));
  }
});

test("PR files: the Auto-Secure run never writes workflow files", () => {
  const paths = buildPrFiles({ changes, appDir: ".", workflow: false }).map((f) => f.path);
  assert.ok(!paths.some((p) => p.startsWith(".github/")));
  assert.ok(paths.includes("vibeguard-tests/run.mjs"));
});
