import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk } from "../src/util.js";
import { scanConfig } from "../src/scanners/config.js";
import { checkLiveHeaders } from "../src/passive/headers.js";

function scan(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-cfg-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
  return scanConfig(root, walk(root)).map((f) => `${f.rule}:${f.file}:${f.severity}`).sort();
}

test("flags open Firebase rules and CORS that trusts everyone", (t) => {
  assert.deepStrictEqual(scan(t, {
    "firestore.rules": "match /a {\n allow read: if true;\n allow write: if request.auth != null;\n}\n",
    "database.rules.json": '{"rules":{".write": true}}',
    "s.js": "app.use(cors({ origin: true, credentials: true }));\n",
  }), ["CORS-002:s.js:HIGH", "FB-001:database.rules.json:CRITICAL", "FB-001:firestore.rules:HIGH", "FB-002:firestore.rules:MEDIUM"]);
});

test("accepts owner-only rules and a fixed origin list", (t) => {
  assert.deepStrictEqual(scan(t, {
    "firestore.rules": "allow read, write: if request.auth.uid == userId;\n",
    "s.js": 'app.use(cors({ origin: ["https://a.com"], credentials: true }));\n',
  }), []);
});

test("live check reports open CORS and weak cookies without leaking values", async () => {
  const fake = async (u, o) => {
    const h = new Headers({ "access-control-allow-origin": o.headers.origin, "access-control-allow-credentials": "true" });
    h.append("set-cookie", "sid=topsecret; Path=/");
    return { status: u.startsWith("http:") ? 403 : 200, headers: h };
  };
  const r = await checkLiveHeaders("https://x.test", fake);
  assert.deepStrictEqual(r.filter((f) => /LIVE-00[56]/.test(f.rule)).map((f) => f.rule), ["LIVE-005", "LIVE-006"]);
  assert.ok(!JSON.stringify(r).includes("topsecret"));
});
