import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deviceId } from "../src/device.js";

test("a computer keeps one id, whoever signs in", () => {
  const env = { VIBEGUARD_HOME: fs.mkdtempSync(path.join(os.tmpdir(), "vg-dev-")) };
  const first = deviceId(env);
  assert.match(first, /^[0-9a-f-]{36}$/);
  assert.equal(deviceId(env), first);
});
