import { test } from "node:test";
import assert from "node:assert";
import { areaOf, buildAreas, urgent } from "../src/areas.js";
import { EXPLAIN } from "../../dashboard/public/explain.js";

const ctx = { codeChecked: true, web: true, depsRan: true, unchecked: [], notes: [] };
const status = (areas, id) => areas.find((a) => a.id === id).status;

test("every rule belongs to one of the 15 areas", () => {
  assert.strictEqual(buildAreas([], ctx).length, 15);
  assert.deepStrictEqual(Object.keys(EXPLAIN).filter((r) => !areaOf(r)), []);
});

test("nothing is passed without evidence", () => {
  const clean = buildAreas([], ctx);
  assert.strictEqual(status(clean, "database"), "PASS");
  assert.strictEqual(status(clean, "auth"), "NOT VERIFIED");
  assert.strictEqual(status(buildAreas([], { ...ctx, depsRan: false }), "dependencies"), "NOT VERIFIED");
  assert.ok(buildAreas([], { ...ctx, unchecked: ["Java"] }).every((a) => a.status === "NOT VERIFIED"));
  assert.strictEqual(status(buildAreas([], { ...ctx, notes: ["Deep injection check NOT run (x)."] }), "injection"), "NOT VERIFIED");
});

test("findings decide FAIL or NEEDS REVIEW, and urgent has no repeats", () => {
  const f = (rule, severity, title = rule) => ({ rule, severity, title, file: "a.js", line: 1 });
  const areas = buildAreas([f("RLS-001", "CRITICAL"), f("COOKIE-001", "MEDIUM")], ctx);
  assert.strictEqual(status(areas, "database"), "FAIL");
  assert.strictEqual(status(areas, "session"), "NEEDS REVIEW");
  assert.strictEqual(urgent([f("A", "HIGH", "x"), f("B", "HIGH", "x"), f("C", "HIGH", "y")]).length, 2);
});
