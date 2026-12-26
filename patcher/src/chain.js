// The AI chain: tries the best model first and moves on when one hits its limit or is down.
// Order here is a starting order; `npm run rank` shows how each does on the demo app.
import { geminiGenerate, stripFences } from "./gemini.js";

// Free plans only. Groq allows few tokens a minute, so it gets a much smaller prompt.
const GROQ = "https://api.groq.com/openai/v1";
const SMALL = { context: 6000, maxPrompt: 14000, maxTokens: 4000 };
const OPENROUTER = "https://openrouter.ai/api/v1";
export const SERVER = "https://uxuexnydwrahorlwijja.supabase.co/functions/v1/ai"; // public address, holds no secret

export function buildChain(env = process.env) {
  const has = (k) => !!env[k] && !env[k].startsWith("your-");
  const list = [
    { name: "Gemini Flash", type: "gemini", key: "GEMINI_API_KEY", model: env.GEMINI_MODEL_BIG || "gemini-3.8-flash" },
    { name: "Gemini Flash-Lite", type: "gemini", key: "GEMINI_API_KEY", model: env.GEMINI_MODEL || "gemini-3.5-flash-lite" },
    { name: "GPT-OSS (Groq)", type: "openai", base: GROQ, key: "GROQ_API_KEY", model: env.GROQ_MODEL_1 || "openai/gpt-oss-120b", ...SMALL },
    { name: "Qwen (Groq)", type: "openai", base: GROQ, key: "GROQ_API_KEY", model: env.GROQ_MODEL_2 || "qwen/qwen3.8-27b", ...SMALL },
    { name: "OpenRouter free", type: "openai", base: OPENROUTER, key: "OPENROUTER_API_KEY", model: env.OPENROUTER_MODEL || "openrouter/free" },
  ];
  // The shared VibeGuard AI needs to know who is asking. A person's own keys are used first.
  const signedIn = env.ACTIONS_ID_TOKEN_REQUEST_URL || has("GITHUB_TOKEN");
  return [
    ...list.filter((p) => has(p.key)).map((p) => ({ ...p, apiKey: env[p.key] })),
    ...(signedIn ? [{ name: "VibeGuard AI", type: "server", model: "shared", url: env.VIBEGUARD_SERVER || SERVER }] : []),
    { name: "Ollama (your PC)", type: "ollama", model: env.OLLAMA_MODEL || "qwen2.5-coder:7b" },
  ];
}

async function openaiGenerate({ base, apiKey, model, system, prompt, maxTokens = 8192, fetchImpl = fetch }) {
  const res = await fetchImpl(`${base}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, temperature: 0, max_tokens: maxTokens, messages: [{ role: "system", content: system }, { role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(180000),
  });
  if (!res.ok) throw Object.assign(new Error(`request failed (${res.status})`), { status: res.status });
  const text = String((await res.json())?.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "");
  if (!text.trim()) throw new Error("empty answer");
  return stripFences(text);
}

/** The owner's keys stay on the server. In GitHub Actions it proves who it is without any secret. */
async function serverGenerate({ url, prompt, fetchImpl = fetch, env = process.env }) {
  const headers = { "content-type": "application/json" };
  if (env.ACTIONS_ID_TOKEN_REQUEST_URL) {
    const id = await fetchImpl(`${env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=vibeguard`, { headers: { authorization: `Bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } });
    headers["x-github-oidc"] = (await id.json()).value;
  } else headers["x-github-token"] = env.GITHUB_TOKEN;
  const res = await fetchImpl(url, { method: "POST", headers, body: JSON.stringify({ prompt }), signal: AbortSignal.timeout(140000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `request failed (${res.status})`), { status: res.status });
  return stripFences(String(data.text || ""));
}

const resting = new Map(); // model -> time it may be tried again

/** `build(isLocal, contextLimit)` returns the prompt, so small models get a shorter one. */
export async function chainGenerate({ chain, system, build, ollama, fetchImpl, log = () => {}, now = Date.now }) {
  let last = "no AI key is set";
  for (const p of chain) {
    const id = `${p.name}|${p.model}`;
    if ((resting.get(id) || 0) > now()) continue;
    try {
      const prompt = build(p.type === "ollama", p.context);
      if (p.maxPrompt && prompt.length + system.length > p.maxPrompt) continue; // too big for this one, not a failure
      const reply = p.type === "gemini" ? await geminiGenerate({ apiKey: p.apiKey, model: p.model, system, prompt, fetchImpl })
        : p.type === "openai" ? await openaiGenerate({ ...p, system, prompt, fetchImpl })
        : p.type === "server" ? await serverGenerate({ url: p.url, prompt, fetchImpl })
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
