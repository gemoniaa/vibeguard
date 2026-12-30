import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk } from "../src/util.js";
import { scanLogin } from "../src/scanners/login.js";
import { loginTest } from "../src/access-test.js";

function scan(t, text) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-login-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, "s.js"), text);
  return scanLogin(root, walk(root));
}

test("flags weak login code without copying the key into the report", (t) => {
  const r = scan(t, [
    "if (password.length < 6) fail();",
    'jwt.sign({ id }, "my-hidden-key", { expiresIn: "1h" });',
    "jwt.sign({ id }, process.env.KEY);",
    "if (user.password === req.body.password) ok();",
  ].join("\n"));
  assert.deepStrictEqual(r.map((f) => `${f.rule}:${f.line}`).sort(), ["LOGIN-001:1", "LOGIN-002:3", "LOGIN-003:2", "LOGIN-004:4"]);
  assert.ok(!JSON.stringify(r).includes("my-hidden-key"));
});

test("accepts safe login code", (t) => {
  assert.deepStrictEqual(scan(t, 'if (password.length < 8) fail();\njwt.sign({ id }, process.env.KEY, { expiresIn: "1h" });\nawait bcrypt.compare(req.body.password, user.hash);\nif (password !== confirmPassword) fail();\n'), []);
});

test("login test sees whether wrong passwords get blocked", async () => {
  const login = { path: "/login", body: {} };
  let n = 0;
  const limited = await loginTest({ base: "http://localhost:1", login, fetchImpl: async () => ({ status: ++n > 5 ? 429 : 401 }) });
  assert.deepStrictEqual([limited.result, limited.why], ["SAFE", "blocked after 6 tries"]);
  const open = await loginTest({ base: "http://localhost:1", login, fetchImpl: async () => ({ status: 401 }) });
  assert.strictEqual(open.result, "CHECK");
  await assert.rejects(loginTest({ base: "https://example.com", login }), /Only localhost/);
});
