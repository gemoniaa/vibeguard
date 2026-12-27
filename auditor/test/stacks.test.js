import { scanLogs } from "../src/scanners/logs.js";
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk } from "../src/util.js";
import { detectStack } from "../src/stack.js";
import { scanWeb } from "../src/scanners/web.js";
import { scanServers } from "../src/scanners/servers.js";

function project(t, map) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, body] of Object.entries(map)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), body);
  }
  const files = walk(dir);
  return { stack: detectStack(files), rules: [...scanWeb(dir, files), ...scanServers(dir, files)].map((f) => f.rule).sort() };
}

test("Express monorepo: stack found, unsafe routes flagged", (t) => {
  const r = project(t, {
    "apps/api/package.json": '{"dependencies":{"express":"4","mongodb":"6"}}',
    "apps/api/server.js": 'app.post("/login", h);\napp.delete("/users/:id", h);\ndb.query(`select * from u where id=${id}`);\n',
  });
  assert.deepStrictEqual(r.stack.detected, ["Express", "MongoDB"]);
  assert.deepStrictEqual(r.rules, ["API-001", "INJ-002", "RATE-001"]);
});

test("HTML app: XSS and browser password check flagged, escaped output is not", (t) => {
  const r = project(t, {
    "a.html": "<script>const user = await (await fetch(url)).json();\nel.innerHTML = `<b>${user.name}</b>`;\nif (password === expected) go();\nel.innerHTML = `<b>${escapeHtml(x)}</b>`;</script>",
  });
  assert.deepStrictEqual(r.rules, ["AUTH-001", "XSS-001"]);
});

test("HTML writes with no visible outside source are only unconfirmed", (t) => {
  const r = project(t, { "boot.js": "const lines = [\"a\", \"b\"];\nfor (const l of lines) el.innerHTML += `<p>${l}</p>`;\n" });
  assert.deepStrictEqual(r.rules, ["XSS-003"]);
});

test("outside data followed through a callback is confirmed", (t) => {
  const r = project(t, { "a.js": "const rows = await res.json();\nrows.forEach((row) => { el.innerHTML += `<li>${row.name}</li>`; });\n" });
  assert.deepStrictEqual(r.rules, ["XSS-001"]);
});

test("long signed links and a request address that is fetched are found", (t) => {
  const r = project(t, { "lib/a.js": "const { url } = req.body;\nawait fetch(url);\nawait store.createSignedUrl(path, 60 * 60 * 24 * 365);\n" });
  assert.deepStrictEqual(r.rules, ["SSRF-001", "UPL-005"]);
});

test("short signed links and allow-listed fetches are not reported", (t) => {
  const r = project(t, { "lib/a.js": "const { url } = req.body;\nif (ALLOWED_HOSTS.includes(new URL(url).hostname)) await fetch(url);\nawait store.createSignedUrl(path, 3600);\n" });
  assert.deepStrictEqual(r.rules, []);
});

test("a secret word after a log call is not a logged secret", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "a.js"), "console.log(`Downloading ${name}`); clone(name, token, dir);\n");
  fs.writeFileSync(path.join(dir, "b.js"), "console.log(\"sent\", token);\n");
  assert.deepStrictEqual(scanLogs(dir, walk(dir)).filter((f) => f.rule === "LOG-002").map((f) => f.file), ["b.js"]);
});

test("Python and server actions", (t) => {
  const r = project(t, {
    "requirements.txt": "fastapi\n",
    "main.py": '@app.post("/items")\ndef add(x): db.execute(f"insert into t values ({x})")\n',
    "app/actions.js": '"use server";\nexport async function remove(id) { await db.from("t").delete().eq("id", id); }\n',
  });
  assert.ok(r.stack.detected.includes("FastAPI"));
  assert.deepStrictEqual(r.rules, ["API-001", "API-004", "INJ-002"]);
});

test("clean protected route is not flagged; unsupported language is reported", (t) => {
  const r = project(t, { "s.js": 'app.post("/items", requireAuth, h);\n', "x.php": "<?php" });
  assert.deepStrictEqual(r.rules, []);
  assert.deepStrictEqual(r.stack.not_checked, ["PHP"]);
});

test("server risks: SSRF, path, prompt, upload, errors, CSRF", (t) => {
  const r = project(t, { "s.js": [
    "fetch(req.query.url);", "fs.readFile(req.query.file, cb);", 'ai({ role: "system", content: `You are ${req.body.x}` });',
    'multer({ dest: "up/" });', "res.json({ error: err.message });", "try { a(); } catch (e) {}", "app.use(session({ secret: s }));",
  ].join("\n") });
  assert.deepStrictEqual(r.rules, ["AI-001", "CSRF-001", "ERR-001", "LOG-001", "PATH-001", "SSRF-001", "UPL-001"]);
});

test("safe versions of the same code are not flagged", (t) => {
  const r = project(t, { "s.js": 'fetch("https://api.example.com");\nfs.readFile(path.join(dir, path.basename(req.query.f)));\nres.json({ error: "Something went wrong" });\ntry { a(); } catch (e) { console.error(e); }\n' });
  assert.deepStrictEqual(r.rules, []);
});
