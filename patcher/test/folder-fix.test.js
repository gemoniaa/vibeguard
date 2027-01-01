import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fixFolder, undoFolder, lastBackup } from "../src/folder-fix.js";

const PAGE = "<script>\r\nconst escapeHtml = (s) => String(s);\r\nconst name = location.hash;\r\nel.innerHTML = `<b>${name}</b>`;\r\n</script>\r\n";
const answer = (during = () => {}) => async () => {
  during();
  const edits = JSON.stringify([{ find: "${name}", replace: "${escapeHtml(name)}" }]);
  return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: edits }] } }] }) };
};

function setup(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vg-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const app = path.join(tmp, "app");
  fs.mkdirSync(app);
  fs.writeFileSync(path.join(app, "a.html"), PAGE);
  fs.writeFileSync(path.join(app, ".env"), "X=1\n");
  const page = () => fs.readFileSync(path.join(app, "a.html"), "utf8");
  return { app, page, data: path.join(tmp, "data"), config: { apiKey: "k", model: "m" } };
}

test("folder fix backs up, keeps line endings and can be undone", async (t) => {
  const o = setup(t);
  const r = await fixFolder({ target: o.app, data: o.data, config: o.config, fetchImpl: answer() });
  assert.ok(r.changed.includes("a.html"));
  assert.match(o.page(), /escapeHtml/);
  assert.ok(!/(?<!\r)\n/.test(o.page()), "Windows line endings are kept");
  assert.strictEqual(fs.readFileSync(path.join(o.app, ".env"), "utf8"), "X=1\n");
  const undone = undoFolder(o.data, o.app);
  assert.deepStrictEqual(undone.kept, []);
  assert.strictEqual(o.page(), PAGE);
  assert.strictEqual(lastBackup(o.data, o.app), null);
  assert.deepStrictEqual(fs.readdirSync(o.app).sort(), [".env", "a.html"]);
});

test("a file edited during the fix is not overwritten", async (t) => {
  const o = setup(t);
  const mine = PAGE + "<!-- mine -->";
  const r = await fixFolder({ target: o.app, data: o.data, config: o.config, fetchImpl: answer(() => fs.writeFileSync(path.join(o.app, "a.html"), mine)) });
  assert.ok(!r.changed.includes("a.html"));
  assert.strictEqual(o.page(), mine);
});

test("undo keeps a file that was edited after the fix", async (t) => {
  const o = setup(t);
  await fixFolder({ target: o.app, data: o.data, config: o.config, fetchImpl: answer() });
  fs.appendFileSync(path.join(o.app, "a.html"), "<!-- mine -->");
  const r = undoFolder(o.data, o.app);
  assert.deepStrictEqual(r.kept, ["a.html"]);
  assert.match(o.page(), /mine/);
  assert.ok(lastBackup(o.data, o.app), "the old copy is still saved");
});

test("endless mode: a model that is not downloaded falls back to one that is, and nothing leaves this computer", async (t) => {
  const o = setup(t);
  const used = [], urls = [];
  const fetchImpl = async (url, init) => {
    urls.push(String(url));
    if (String(url).endsWith("/api/tags")) return { ok: true, json: async () => ({ models: [{ name: "llama3.2:3b" }] }) };
    used.push(JSON.parse(init.body).model);
    return { ok: true, json: async () => ({ response: JSON.stringify([{ find: "${name}", replace: "${escapeHtml(name)}" }]) }) };
  };
  const r = await fixFolder({ target: o.app, data: o.data, config: { provider: "ollama", model: "qwen2.5-coder:7b" }, fetchImpl });
  assert.ok(r.changed.includes("a.html"));
  assert.ok(used.length && used.every((m) => m === "llama3.2:3b"));
  assert.ok(urls.every((u) => u.startsWith("http://127.0.0.1:11434/")), urls.join());
});
