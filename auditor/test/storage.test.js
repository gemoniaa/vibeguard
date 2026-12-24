import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk } from "../src/util.js";
import { scanStorage } from "../src/scanners/storage.js";

function scan(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-store-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
  return scanStorage(root, walk(root));
}

test("flags upload, data and server setup problems", (t) => {
  const found = scan(t, {
    "up.js": "fs.writeFileSync(path.join(dir, req.file.originalname), buf);\nstore.createBucket('a', { public: true });\nfetch('http://api.shop.com/pay');\n",
    "next.config.js": "module.exports = { productionBrowserSourceMaps: true };\n",
    "db.sql": "create table c (\n card_number text\n);\n",
    "Dockerfile": "FROM node:22\nCMD node a.js\n",
    "docker-compose.yml": "environment:\n  POSTGRES_PASSWORD: postgres\n",
  });
  assert.deepStrictEqual(found.map((f) => f.rule).sort(), ["CONF-001", "CONF-002", "CONF-003", "PRIV-001", "PRIV-002", "UPL-003", "UPL-004"]);
  assert.strictEqual(found.find((f) => f.rule === "CONF-002").snippet, "");
});

test("accepts safe versions", (t) => {
  assert.deepStrictEqual(scan(t, {
    "up.js": "const n = randomUUID(); fs.writeFileSync(path.join(dir, n), buf);\nfetch('http://localhost:3000');\n",
    "Dockerfile": "FROM node:22\nUSER node\n",
    "docker-compose.yml": "environment:\n  POSTGRES_PASSWORD: ${DB_PASSWORD}\n",
  }), []);
});
