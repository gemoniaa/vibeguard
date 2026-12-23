import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk } from "../src/util.js";
import { scanLogs } from "../src/scanners/logs.js";

function scan(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-log-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
  return scanLogs(root, walk(root)).map((f) => `${f.rule}:${f.line}`).sort();
}

test("flags secrets in logs, silent important actions and no alerts", (t) => {
  assert.deepStrictEqual(scan(t, { "s.js": [
    "console.log(req.body);",
    'logger.info("login", password);',
    "console.log(`t=${user.token}`);",
    "app.post('/admin/delete', (req, res) => { remove(); });",
  ].join("\n") }), ["ALERT-001:1", "LOG-002:1", "LOG-002:2", "LOG-002:3", "LOG-003:4"]);
});

test("accepts harmless logs and a project with alerts", (t) => {
  assert.deepStrictEqual(scan(t, {
    "package.json": '{"dependencies":{"@sentry/node":"8"}}',
    "s.js": 'console.log("Wrong password");\nconsole.log("token expired", userId);\nlogger.info(tokenCount);\napp.post("/login", (req, res) => { console.log("login tried"); });\n',
  }), []);
});
