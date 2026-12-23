// Cases learned from scanning deliberately weak practice apps.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk, read } from "../src/util.js";
import { scanServers } from "../src/scanners/servers.js";
import { scanTemplates } from "../src/scanners/templates.js";

function project(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-bench-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
  return root;
}

test("login middleware with another name is recognised", (t) => {
  const root = project(t, { "r.js": 'app.post("/profile", isLoggedIn, h.update);\napp.post("/memo", h.add);\n' });
  assert.deepStrictEqual(scanServers(root, walk(root)).map((f) => f.line), [2]);
});

test("NoSQL, XXE and template problems", (t) => {
  const root = project(t, {
    "a.js": "db.find({ $where: `this.id == ${id}` });\nparse(x, { noent: true });\n",
    "b.py": "render_template_string('hi ' + name)\n",
    "c.ejs": "<%- include('x') %>\n<%- user.name %>\n",
  });
  assert.deepStrictEqual(scanTemplates(root, walk(root)).map((f) => `${f.rule}:${f.line}`), ["NOSQL-001:1", "XXE-001:2", "SSTI-001:1", "TPL-001:2"]);
});

test("example code inside <pre> is ignored", (t) => {
  const root = project(t, { "a.html": "<pre>\neval(x)\n</pre>\n<p>ok</p>\n" });
  assert.doesNotMatch(read(path.join(root, "a.html")), /eval/);
  assert.strictEqual(read(path.join(root, "a.html")).split("\n").length, 5);
});

test("IDOR when the handler lives in another file", async (t) => {
  const { scanAccess } = await import("../src/scanners/access.js");
  const root = project(t, {
    "routes.js": 'app.get("/a/:userId", isLoggedIn, h.show);\napp.get("/b/:userId", isLoggedIn, h.mine);\n',
    "h.js": "this.show = (req, res) => { const { userId } = req.params; dao.get(userId); };\n// use req.session here\nthis.mine = (req, res) => { if (req.params.userId !== req.session.userId) return; };\n",
  });
  assert.deepStrictEqual(scanAccess(root, walk(root)).map((f) => f.line), [1]);
});

test("password saved without hashing", async (t) => {
  const { scanLogin } = await import("../src/scanners/login.js");
  const root = project(t, {
    "bad.js": "const user = {\n  userName,\n  password\n};\nusers.insert(user);\n",
    "good.js": "const user = { userName, password: bcrypt.hashSync(password) };\nusers.insert(user);\n",
  });
  assert.deepStrictEqual(scanLogin(root, walk(root)).map((f) => `${f.rule}:${f.file}`), ["LOGIN-005:bad.js"]);
});
