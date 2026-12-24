import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk } from "../src/util.js";
import { scanSession } from "../src/scanners/session.js";

function scan(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-sess-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return scanSession(root, walk(root)).map((f) => f.rule).sort();
}

test("flags weak session, reset and verification setups", (t) => {
  assert.deepStrictEqual(scan(t, {
    "api/login.js": 'if (!u) return res.json({ error: "User not found" }); check(password);\nlocalStorage.setItem("token", x);\njwt.sign(u, k, { expiresIn: "365d" });\n',
    "api/forgot.js": "const token = crypto.randomUUID(); save(token);\n",
    "api/otp.js": "const otp = Math.floor(Math.random() * 9000);\n",
    "supabase/config.toml": "[auth.email]\nenable_confirmations = false\n",
  }), ["LOGIN-006", "RESET-001", "RESET-002", "SESS-001", "SESS-002", "VERIFY-001"]);
});

test("accepts safe versions", (t) => {
  assert.deepStrictEqual(scan(t, {
    "api/login.js": 'return res.json({ error: "Wrong email or password" }); check(password);\nlocalStorage.setItem("theme", x);\njwt.sign(u, k, { expiresIn: "1h" });\n',
    "api/forgot.js": "const token = crypto.randomUUID(); save(token, { expiresAt });\n",
    "api/ui.js": "const color = Math.random();\n",
  }), []);
});
