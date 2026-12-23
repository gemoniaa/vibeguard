import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk } from "../src/util.js";
import { scanErrors } from "../src/scanners/errors.js";

function scan(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-err-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return scanErrors(root, walk(root)).map((f) => `${f.rule}:${f.file}`).sort();
}

test("flags unhandled routes, debug mode and a missing error page", (t) => {
  assert.deepStrictEqual(scan(t, {
    "server.js": "app.get('/a', async (req, res) => { await db.get(); });\n",
    "app/page.js": "export default () => null;\n",
    "app/api/x/route.js": "export async function POST(r) { const b = await r.json(); }\n",
    "main.py": "app.run(debug=True)\n",
    "site/settings.py": "DEBUG = True\n",
  }), ["ERR-002:app/api/x/route.js", "ERR-002:server.js", "ERR-003:main.py", "ERR-003:site/settings.py", "PAGE-001:app"]);
});

test("accepts handled code", (t) => {
  assert.deepStrictEqual(scan(t, {
    "server.js": "app.get('/a', async (req, res) => { await db.get(); });\napp.use((err, req, res, next) => res.sendStatus(500));\n",
    "app/page.js": "export default () => null;\n",
    "app/error.js": "export default () => null;\n",
    "app/api/x/route.js": "export async function POST(r) { try { await r.json(); } catch (e) { console.error(e); } }\n",
    "main.py": "app.run(debug=False)\n",
  }), []);
});
