import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk } from "../src/util.js";
import { scanAuthz } from "../src/scanners/authz.js";

function scan(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-authz-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
  return scanAuthz(root, walk(root)).map((f) => f.rule).sort();
}

test("flags trusting the browser, leaking users and unchecked input", (t) => {
  assert.deepStrictEqual(scan(t, {
    "a.js": 'app.post("/o", async (req, res) => { await db.orders.create({ userId: req.body.userId }); });\n',
    "b.js": 'app.get("/me", async (req, res) => { const user = await find(); /* has password */ q("password"); res.json(user); });\n',
    "c.jsx": '"use client";\nif (user.role !== "admin") router.push("/");\n',
  }), ["ADMIN-002", "API-005", "API-006", "IDOR-002"]);
});

test("accepts safe versions", (t) => {
  assert.deepStrictEqual(scan(t, {
    "a.js": 'app.post("/o", async (req, res) => { const d = schema.safeParse(req.body); await db.orders.create({ userId: req.user.id }); });\n',
    "b.js": 'app.get("/me", async (req, res) => { const user = await find().select("-password"); res.json(user); });\n',
    "c.jsx": '"use client";\nreturn <p>{user.name}</p>;\n',
  }), []);
});
