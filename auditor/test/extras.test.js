import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk } from "../src/util.js";
import { scanExtras } from "../src/scanners/extras.js";

function scan(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-extra-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
  return scanExtras(root, walk(root)).map((f) => f.rule).sort();
}

test("flags abuse, upload, forged request and AI risks", (t) => {
  assert.deepStrictEqual(scan(t, {
    "a.js": 'app.use(express.json({ limit: "50mb" }));\nres.cookie("s", v, { sameSite: "none" });\n',
    "b.js": "supabase.storage.from('a').upload(p, f);\n",
    "c.js": "new OpenAI({ dangerouslyAllowBrowser: true });\nawait ai.chat.completions.create({});\neval(completion.text);\n",
    "d.js": "supabase.auth.signUp({ email });\n",
    "v.py": "@csrf_exempt\ndef v(r): pass\n",
  }), ["AI-002", "AI-003", "AI-004", "BOT-001", "CSRF-002", "CSRF-003", "DOS-001", "UPL-002"]);
});

test("accepts protected code", (t) => {
  assert.deepStrictEqual(scan(t, {
    "a.js": 'app.use(express.json({ limit: "1mb" }));\n',
    "b.js": "if (f.size > MAX) return;\nsupabase.storage.from('a').upload(p, f);\n",
    "c.js": "await ai.chat.completions.create({ max_tokens: 500 });\n",
    "d.js": "supabase.auth.signUp({ email, options: { captchaToken } });\n",
  }), []);
});
