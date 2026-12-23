import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { walk } from "../src/util.js";
import { scanAccess } from "../src/scanners/access.js";
import { accessTest } from "../src/access-test.js";

test("flags records opened by id without owner check, and open admin pages", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-acc-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, "s.js"), [
    "app.get('/o/:id', auth, async (req, res) => res.json(await Order.findById(req.params.id)));",
    "app.get('/m/:id', auth, async (req, res) => res.json(await Order.findOne({ _id: req.params.id, owner: req.user.id })));",
    "app.get('/admin/users', auth, async (req, res) => res.json(await User.find()));",
    "app.get('/admin/ok', auth, requireAdmin, handler);",
  ].join("\n"));
  assert.deepStrictEqual(scanAccess(root, walk(root)).map((f) => `${f.rule}:${f.line}`), ["IDOR-001:1", "ADMIN-001:3"]);
});

test("two-user test catches a real leak on a running app", async (t) => {
  const server = http.createServer((req, res) => {
    const user = req.headers.authorization;
    const allowed = req.url === "/leaky" ? Boolean(user) : user === "Bearer a";
    res.writeHead(allowed ? 200 : 403).end(allowed ? "secret of A" : "no");
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const r = await accessTest({ base, paths: ["/leaky", "/safe"], tokenA: "a", tokenB: "b" });
  assert.deepStrictEqual(r.map((x) => x.result), ["LEAK", "SAFE", "SAFE", "SAFE"]);
});

test("refuses other people's sites and paths that leave the app", async () => {
  await assert.rejects(accessTest({ base: "https://example.com", paths: ["/"] }), /Only localhost/);
  await assert.rejects(accessTest({ base: "http://localhost:1", paths: ["https://evil.test/x"], tokenA: "a" }), /must stay/);
});
