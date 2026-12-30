import { test } from "node:test";
import assert from "node:assert";
import { recommend, parseNvidia, readSpecs } from "../src/hardware.js";
import { pullModel } from "../src/local-ai.js";

const pick = (ramGb, cores, vramGb, diskGb = 100) => recommend({ ramGb, cores, gpu: { vramGb }, diskGb }).model?.name || null;

test("suggests a model that fits the computer", () => {
  assert.strictEqual(pick(4, 8, 0), null);
  assert.strictEqual(pick(8, 8, 0), "qwen2.5-coder:3b");
  assert.strictEqual(pick(16, 12, 0), "qwen2.5-coder:7b");
  assert.strictEqual(pick(16, 4, 0), "qwen2.5-coder:3b");
  assert.strictEqual(pick(16, 12, 12), "qwen2.5-coder:14b");
  assert.strictEqual(pick(32, 16, 0, 8), "qwen2.5-coder:7b");
  assert.strictEqual(pick(16, 12, 0, 2), null);
});

test("reads graphics memory and this computer", async () => {
  assert.deepStrictEqual(parseNvidia("NVIDIA GeForce RTX 4060, 8188\n"), { name: "NVIDIA GeForce RTX 4060", vramGb: 8 });
  assert.strictEqual(parseNvidia(""), null);
  const specs = await readSpecs();
  assert.ok(specs.ramGb > 0 && specs.cores > 0 && specs.cpu);
});

test("download reports progress and notices a cut-off", async () => {
  const reply = (...events) => async () => ({ ok: true, body: [new TextEncoder().encode(events.map((e) => JSON.stringify(e) + "\n").join(""))] });
  const seen = [];
  await pullModel("qwen2.5-coder:3b", (p) => seen.push(p.percent), { fetchImpl: reply({ status: "pulling", total: 10, completed: 5 }, { status: "success" }) });
  assert.deepStrictEqual(seen, [50, null]);
  await assert.rejects(pullModel("qwen2.5-coder:3b", () => {}, { fetchImpl: reply({ status: "pulling" }) }), /stopped early/);
  await assert.rejects(pullModel("anything:1b", () => {}), /Unknown/);
});
