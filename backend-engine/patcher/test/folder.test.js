import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("a folder on this computer is checked without GitHub and is not changed", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vg-folder-"));
  const app = path.join(tmp, "my app");
  const empty = path.join(tmp, "photos");
  fs.mkdirSync(app);
  fs.mkdirSync(empty);
  const page = "<script>\nel.innerHTML = `<b>${location.hash}</b>`;\n</script>\n";
  fs.writeFileSync(path.join(app, "index.html"), page);
  const port = 4600 + (process.pid % 500);
  const server = spawn(process.execPath, [path.join(root, "dashboard/server.js")], { env: { ...process.env, DASHBOARD_PORT: String(port), VIBEGUARD_DATA: path.join(tmp, "data") } });
  t.after(() => { server.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });
  await new Promise((resolve, reject) => {
    server.stdout.on("data", (d) => String(d).includes("running") && resolve());
    server.once("exit", () => reject(new Error("server stopped")));
  });
  const post = async (url, body) => (await fetch(`http://127.0.0.1:${port}${url}`, { method: "POST", headers: { "x-vibeguard": "1", "content-type": "application/json" }, body: JSON.stringify(body) })).text();

  const ok = await post("/api/audit", { mode: "folder", folder: app });
  assert.match(ok, /"XSS-001"/);
  assert.match(await post("/api/audit", { mode: "folder", folder: empty }), /No code files/);
  assert.match(await post("/api/audit", { mode: "folder", folder: "relative/path" }), /Choose a folder/);
  assert.match(await post("/api/undo-folder", { mode: "folder", folder: app }), /nothing to undo/);
  assert.strictEqual(fs.readFileSync(path.join(app, "index.html"), "utf8"), page);
  assert.deepStrictEqual(fs.readdirSync(app), ["index.html"]);
});
