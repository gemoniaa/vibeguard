import test from "node:test";
import assert from "node:assert";
import { verdict } from "../../dashboard/public/verdict.js";

const areas = [{ status: "PASS" }, { status: "NOT VERIFIED" }];

test("serious problems mean not ready", () => {
  const v = verdict({ CRITICAL: 1, HIGH: 2, total: 5 }, areas);
  assert.strictEqual(v.title, "Not ready to launch");
  assert.strictEqual(v.serious, 3);
});

test("no serious problem never claims the app is safe", () => {
  const v = verdict({ CRITICAL: 0, HIGH: 0, total: 2 }, areas);
  assert.strictEqual(v.title, "No serious problem found");
  assert.match(v.detail, /2 smaller items.*1 of 2 areas.*not a guarantee/);
});
