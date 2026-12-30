import { test } from "node:test";
import assert from "node:assert";
import { pickModel, localStatus, ollamaHost } from "../src/local-ai.js";

const list = (...names) => names.map((name) => ({ name }));

test("picks a coding model and never a cloud or embedding one", () => {
  assert.strictEqual(pickModel(list("llama3:8b", "qwen2.5-coder:7b")), "qwen2.5-coder:7b");
  assert.strictEqual(pickModel(list("qwen3-coder:480b-cloud", "nomic-embed-text", "llama3:8b")), "llama3:8b");
  assert.strictEqual(pickModel(list("gpt-oss:120b-cloud")), null);
  assert.strictEqual(pickModel(list("llama3:latest"), "llama3"), "llama3:latest");
  assert.strictEqual(pickModel(list("llama3:8b"), "missing"), null);
});

test("local mode refuses another computer and explains what is wrong", async (t) => {
  const old = process.env.OLLAMA_HOST;
  t.after(() => (old === undefined ? delete process.env.OLLAMA_HOST : (process.env.OLLAMA_HOST = old)));
  process.env.OLLAMA_HOST = "http://example.com:11434";
  assert.throws(() => ollamaHost(), /this computer/);
  delete process.env.OLLAMA_HOST;
  assert.match((await localStatus(async () => { throw new Error("x"); })).message, /not running/);
  assert.match((await localStatus(async () => ({ ok: true, json: async () => ({ models: [] }) }))).message, /No model is downloaded/);
});
