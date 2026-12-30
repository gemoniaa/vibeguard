import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { dropFalseAlarms } from "../src/false-alarms.js";

test("explained catches, rule patterns and test fixtures are not reported; real ones are", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-fa-"));
  fs.writeFileSync(path.join(dir, "a.js"), [
    "try { a(); } catch { /* the folder is already gone */ }",
    "try { b(); } catch {}",
    "try { c(); } catch { /* x */ }",
    "    re: /csrf\\s*:\\s*false/g,",
  ].join("\n"));
  const f = (rule, line, file = "a.js") => ({ rule, line, file });
  const kept = dropFalseAlarms(dir, [f("LOG-001", 1), f("LOG-001", 2), f("LOG-001", 3), f("CSRF-002", 4), f("COOKIE-001", 1, "test/x.test.js"), f("SECRET-001", 1, "test/x.test.js")]);
  assert.deepEqual(kept.map((k) => `${k.rule}:${k.line}`), ["LOG-001:2", "LOG-001:3", "SECRET-001:1"]);
});
