import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EXPLAIN } from "../../dashboard/public/explain.js";
import { walk } from "../src/util.js";

test("every audit rule has a plain-English explanation", () => {
  const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src");
  const ids = new Set(walk(src).flatMap((f) => fs.readFileSync(f, "utf8").match(/\b[A-Z]{3,6}-\d{3}\b/g) || []));
  assert.ok(ids.size > 20);
  assert.deepStrictEqual([...ids].filter((id) => !EXPLAIN[id]), []);
});
