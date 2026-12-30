import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { clearKeys, CONFIG_NAMES } from "../src/keys.js";

test("clearing credentials removes AI and Cloudflare values", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "vibeguard-keys-"));
  const previous = process.env.VIBEGUARD_HOME;
  process.env.VIBEGUARD_HOME = home;
  t.after(() => {
    if (previous === undefined) delete process.env.VIBEGUARD_HOME;
    else process.env.VIBEGUARD_HOME = previous;
    fs.rmSync(home, { recursive: true, force: true });
  });
  const env = Object.fromEntries(CONFIG_NAMES.map((name) => [name, "stored"]));
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, "keys.json"), "{}");

  clearKeys(env);

  for (const name of CONFIG_NAMES) assert.equal(env[name], undefined);
  assert.equal(fs.existsSync(path.join(home, "keys.json")), false);
});
