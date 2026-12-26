// The AI chain: tries the best model first and moves on when one hits its limit or is down.
// Order here is a starting order; `npm run rank` shows how each does on the demo app.
import { geminiGenerate, stripFences } from "./gemini.js";

const NVIDIA = "https://integrate.api.nvidia.com/v1";
const OPENROUTER = "https://openrouter.ai/api/v1";

export function buildChain(env = process.env) {
  const has = (k) => !!env[k] && !env[k].startsWith("your-");
  const list = [
    { name: "Kimi (NVIDIA)", type: "openai", base: NVIDIA, key: "NVIDIA_API_KEY", model: env.NVIDIA_MODEL_1 || "moonshotai/kimi-k3.1-pro" },
    { name: "DeepSeek (NVIDIA)", type: "openai", base: NVIDIA, key: "NVIDIA_API_KEY", model: env.NVIDIA_MODEL_2 || "deepseek-ai/deepseek-v4.1-flash" },
    { name: "Gemini Flash", type: "gemini", key: "GEMINI_API_KEY", model: env.GEMINI_MODEL_BIG || "gemini-3.8-flash" },
    { name: "Gemini Flash-Lite", type: "gemini", key: "GEMINI_API_KEY", model: env.GEMINI_MODEL || "gemini-3.5-flash-lite" },
    { name: "OpenRouter free", type: "openai", base: OPENROUTER, key: "OPENROUTER_API_KEY", model: env.OPENROUTER_MODEL || "openrouter/free" },
  ];
  return [
    ...list.filter((p) => has(p.key)).map((p) => ({ ...p, apiKey: env[p.key] })),
    { name: "Ollama (your PC)", type: "ollama", model: env.OLLAMA_MODEL || "qwen2.5-coder:7b" },
  ];
}

async function openaiGenerate({ base, apiKey, model, system, prompt, fetchImpl = fetch }) {
  const res = await fetchImpl(`${base}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, temperature: 0, max_tokens: 8192, messages: [{ role: "system", content: system }, { role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(180000),
  });
  if (!res.ok) throw Object.assign(new Error(`request failed (${res.status})`), { status: res.status });
  const text = String((await res.json())?.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "");
  if (!text.trim()) throw new Error("empty answer");
  return stripFences(text);
}

const resting = new Map(); // model -> time it may be tried again

/** `build(isLocal)` returns the prompt, so the small local model gets a shorter one. */
export async function chainGenerate({ chain, system, build, ollama, fetchImpl, log = () => {}, now = Date.now }) {
  let last = "no AI key is set";
  for (const p of chain) {
    const id = `${p.name}|${p.model}`;
    if ((resting.get(id) || 0) > now()) continue;
    try {
      const prompt = build(p.type === "ollama");
      const reply = p.type === "gemini" ? await geminiGenerate({ apiKey: p.apiKey, model: p.model, system, prompt, fetchImpl })
        : p.type === "openai" ? await openaiGenerate({ ...p, system, prompt, fetchImpl })
        : await ollama({ model: p.model, system, prompt, fetchImpl });
      return { reply, name: p.name };
    } catch (e) {
      last = `${p.name}: ${e.message.slice(0, 120)}`;
      // a wrong key or model will not fix itself soon; a limit or outage will
      resting.set(id, now() + ([400, 401, 403, 404].includes(e.status) ? 3600_000 : 90_000));
      log(`${p.name} is not available right now, trying the next AI`);
    }
  }
  throw Object.assign(new Error(`No AI could answer. Last problem: ${last}`), { fatal: true });
}
export const restAll = () => resting.clear();
