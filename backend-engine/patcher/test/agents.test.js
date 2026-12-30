import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { loadAgent, allStatus } from "../agents/index.js";
import ollama from "../agents/ollama.js";

const withServer = async (handler, fn) => {
  const srv = http.createServer(handler);
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const old = process.env.OLLAMA_HOST;
  process.env.OLLAMA_HOST = `http://127.0.0.1:${srv.address().port}`;
  try { await fn(); } finally { process.env.OLLAMA_HOST = old ?? ""; if (old === undefined) delete process.env.OLLAMA_HOST; srv.close(); }
};

test("Agents: unknown agent name gives a clear error", async () => {
  await assert.rejects(() => loadAgent("nope"), /Unknown agent/);
});

test("Agents: teammate placeholder reports OFF and is fatal if used", async () => {
  const a = await loadAgent("teammate");
  assert.equal((await a.status()).ok, false);
  await assert.rejects(() => a.generate({}), (e) => e.fatal === true);
});

test("Agents: Ollama status toggle is OFF when nothing is running", async () => {
  process.env.OLLAMA_HOST = "http://127.0.0.1:9"; // closed port
  const st = await ollama.status();
  delete process.env.OLLAMA_HOST;
  assert.equal(st.ok, false);
  assert.match(st.message, /off|not reachable/i);
});

test("Agents: Ollama status ON when running with the model; hints when model missing", async () => {
  process.env.OLLAMA_MODEL = "qwen2.5-coder:7b";
  await withServer((req, res) => res.end(JSON.stringify({ models: [{ name: "qwen2.5-coder:7b" }] })), async () => {
    assert.equal((await ollama.status()).ok, true);
  });
  await withServer((req, res) => res.end(JSON.stringify({ models: [{ name: "llama3:8b" }] })), async () => {
    const st = await ollama.status();
    assert.equal(st.ok, false);
    assert.match(st.message, /ollama pull/);
  });
  delete process.env.OLLAMA_MODEL;
});

test("Safety: every agent's output is validated, even from the local model", async () => {
  await withServer((req, res) => {
    if (req.url === "/api/generate") return res.end(JSON.stringify({ response: 'import cp from "child_process";\nexport async function GET() {}' }));
    res.end("{}");
  }, async () => {
    const a = await loadAgent("ollama");
    await assert.rejects(() => a.generate({ file: "x", source: "", findings: [] }), /unsafe/);
  });
});

test("Agents: Ollama returns clean file text (fences stripped)", async () => {
  await withServer((req, res) => res.end(JSON.stringify({ response: "```js\nexport async function GET() { return 1 }\n```" })), async () => {
    const a = await loadAgent("ollama");
    const out = await a.generate({ file: "x", source: "", findings: [] });
    assert.match(out, /^export async function GET/);
    assert.doesNotMatch(out, /```/);
  });
});

test("Agents: status list covers all three", async () => {
  const rows = await allStatus();
  assert.deepEqual(rows.map((r) => r.name), ["gemini", "ollama", "teammate"]);
});
