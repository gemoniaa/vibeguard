import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { projectContext } from "../src/fix-any.js";

test("AI sees the whole project, connected files first, never secret files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-ctx-"));
  const put = (name, text) => fs.writeFileSync(path.join(dir, name), text);
  put("api.js", "export const api = 1;");
  put("aaa.js", "const unrelated = 1;");
  put("login.js", 'import { api } from "./api.js";');
  put("keys.js", "const key = 'x';");
  put("package-lock.json", "{}");
  const all = projectContext(dir, "api.js", new Set(["keys.js"]), 10_000);
  assert.ok(all.text.indexOf("login.js") < all.text.indexOf("aaa.js"));
  assert.ok(!all.text.includes("keys.js") && !all.text.includes("package-lock") && !all.text.includes("--- api.js"));
  const small = projectContext(dir, "api.js", new Set(["keys.js"]), 60);
  assert.ok(small.text.includes("login.js"));
  assert.equal(small.skipped, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});
