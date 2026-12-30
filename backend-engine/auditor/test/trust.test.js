import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk } from "../src/util.js";
import { scanTrust } from "../src/scanners/trust.js";

function scan(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-trust-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
  return scanTrust(root, walk(root)).map((f) => `${f.rule}:${f.file}`).sort();
}

test("flags fake-able webhooks, unsafe loading and unchecked scripts", (t) => {
  assert.deepStrictEqual(scan(t, {
    "s.js": "app.post('/webhook', (req, res) => { grant(req.body); });\napp.post('/x', (req) => verify(req));\n",
    "m.py": "@app.post('/hooks/pay')\ndef h():\n    grant(request.json)\n\ndata = pickle.loads(blob)\n",
    "i.html": '<script src="https://cdn.jsdelivr.net/npm/x@1/x.js"></script>\n',
  }), ["DATA-001:m.py", "HOOK-001:m.py", "HOOK-001:s.js", "SRI-001:i.html"]);
});

test("accepts verified webhooks and safe code", (t) => {
  assert.deepStrictEqual(scan(t, {
    "s.js": "app.post('/webhook', (req, res) => { stripe.webhooks.constructEvent(req.body, sig, key); });\n",
    "m.py": "data = yaml.load(f, Loader=yaml.SafeLoader)\n",
    "i.html": '<script src="https://unpkg.com/x@1/x.js" integrity="sha384-a" crossorigin></script>\n<script src="https://js.stripe.com/v3/"></script>\n',
  }), []);
});
