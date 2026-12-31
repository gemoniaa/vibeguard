import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fixProject, applyEdits, aiConfig } from "../src/fix-any.js";

const PAGE = "<script>\nconst escapeHtml = (s) => String(s);\nconst name = location.hash;\nel.innerHTML = `<b>${name}</b>`;\n</script>\n";
const reply = (edits) => async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(edits) }] } }] }) });

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, "app"));
  fs.writeFileSync(path.join(dir, "app/a.html"), PAGE);
  fs.writeFileSync(path.join(dir, "app/.env"), "X=1\n");
  return { target: path.join(dir, "app"), out: path.join(dir, "out"), config: { apiKey: "test", model: "m" } };
}

test("good edit is kept; original and .env are untouched", async (t) => {
  const o = setup(t);
  const r = await fixProject({ ...o, fetchImpl: reply([{ find: "${name}", replace: "${escapeHtml(name)}" }]) });
  assert.ok(r.fixed.some((f) => f.rule === "XSS-001"));
  assert.match(fs.readFileSync(path.join(o.out, "a.html"), "utf8"), /escapeHtml/);
  assert.strictEqual(fs.readFileSync(path.join(o.target, "a.html"), "utf8"), PAGE);
  assert.ok(!fs.existsSync(path.join(o.out, ".env")));
});

for (const [name, edits] of [
  ["broken syntax", [{ find: "${name}", replace: "${escapeHtml(name)}`;;) (" }]],
  ["new web address", [{ find: "${name}", replace: "${escapeHtml(name)}${fetch('https://evil.test')}" }]],
  ["change that fixes nothing", [{ find: "<b>", replace: "<i>" }]],
  ["helper that does not exist", [{ find: "${name}", replace: "${cleanHtml(name)}" }]],
]) {
  test(`rejected: ${name}`, async (t) => {
    const o = setup(t);
    const r = await fixProject({ ...o, fetchImpl: reply(edits) });
    assert.ok(r.left.some((f) => f.rule === "XSS-001"));
    assert.strictEqual(fs.readFileSync(path.join(o.out, "a.html"), "utf8"), PAGE);
  });
}

test("ambiguous edit is refused", () => {
  assert.throws(() => applyEdits("a a", [{ find: "a", replace: "b" }]), /exactly once/);
});

test("security headers are added without AI, and an existing vercel.json is kept", async (t) => {
  const o = setup(t);
  const r = await fixProject({ ...o, fetchImpl: reply([]) });
  assert.ok(r.fixed.some((f) => f.rule === "EDGE-001"));
  assert.ok(!r.left.some((f) => f.rule === "EDGE-001"));
  fs.writeFileSync(path.join(o.target, "vercel.json"), "{}");
  await fixProject({ ...o, fetchImpl: reply([]) });
  assert.strictEqual(fs.readFileSync(path.join(o.out, "vercel.json"), "utf8"), "{}");
});

test("Ollama can do the fix, on this computer only", async (t) => {
  const o = setup(t);
  let url;
  const fetchImpl = async (u) => { url = u; return { ok: true, json: async () => ({ response: '[{"find":"${name}","replace":"${escapeHtml(name)}"}]' }) }; };
  const r = await fixProject({ ...o, config: aiConfig("ollama"), fetchImpl });
  assert.ok(r.fixed.some((f) => f.rule === "XSS-001"));
  assert.match(url, /127\.0\.0\.1:11434\/api\/generate/);
  assert.throws(() => aiConfig("other"), /gemini/);
});

test("rejected: fix that imports a package the app does not have", async (t) => {
  const { known, checkImports } = await import("../src/imports.js");
  const { target } = setup(t);
  fs.writeFileSync(path.join(target, "package.json"), '{"dependencies":{"next":"14"}}');
  fs.writeFileSync(path.join(target, "lib.js"), "export const a = 1;\n");
  const have = known(target);
  const check = (code, file = "r.js") => checkImports(file, "", code, have);
  assert.throws(() => check('import { z } from "zod";'), /not installed/);
  assert.throws(() => check('const x = require("./missing");'), /does not exist/);
  assert.throws(() => check("import bleach\n", "v.py"), /does not use/);
  check('import { NextResponse } from "next/server";\nimport fs from "node:fs";\nimport { a } from "./lib";\nimport b from "@/x";');
  check("import os\nfrom html import escape\n", "v.py");
});
