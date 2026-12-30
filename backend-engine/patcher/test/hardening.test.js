import test from "node:test";
import assert from "node:assert";
import { ITEMS, state } from "../../dashboard/public/hardening.js";

test("all 11 items are listed, and only checkable ones can show a finding", () => {
  assert.strictEqual(ITEMS.length, 11);
  const found = [{ rule: "SSRF-001" }, { rule: "UPL-005" }];
  assert.strictEqual(state(ITEMS[2], found).key, "found");
  assert.strictEqual(state(ITEMS[5], found).key, "found");
  assert.strictEqual(state(ITEMS[6], found).key, "clear");
  assert.strictEqual(state(ITEMS[0], found).key, "optional");
});
