// The AI chain: tries the best model first and moves on when one hits its limit or is down.
// Order here is a starting order; `npm run rank` shows how each does on the demo app.
import { deviceId } from "./device.js";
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
  const signedIn = env.ACTIONS_ID_TOKEN_REQUEST_URL || has("GITHUB_TOKEN") || has("VIBEGUARD_ACCOUNT_TOKEN");
  return [
    ...list.filter((p) => has(p.key)).map((p) => ({ ...p, apiKey: env[p.key] })),
    ...(signedIn ? [{ name: "VibeGuard AI", type: "server", model: "shared", url: env.VIBEGUARD_SERVER || SERVER }] : []),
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
async function serverGenerate({ url, prompt, fetchImpl = fetch, env = process.env, used = () => {}, log = () => {} }) {
  const headers = { "content-type": "application/json", "x-vibeguard-live": "1" };
  if (env.ACTIONS_ID_TOKEN_REQUEST_URL) {
    const id = await fetchImpl(`${env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=vibeguard`, { headers: { authorization: `Bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } });
    headers["x-github-oidc"] = (await id.json()).value;
  } else {
    headers["x-vibeguard-device"] = deviceId(env);
    if (env.VIBEGUARD_ACCOUNT_TOKEN) headers["x-vibeguard-token"] = env.VIBEGUARD_ACCOUNT_TOKEN;
    if (env.GITHUB_TOKEN) headers["x-github-token"] = env.GITHUB_TOKEN;
  }
  const res = await fetchImpl(url, { method: "POST", headers, body: JSON.stringify({ prompt }), signal: AbortSignal.timeout(140000) });
  const live = res.ok && res.headers?.get("content-type")?.includes("ndjson");
  const data = live ? await readLive(res, used, log) : await res.json().catch(() => ({}));
  if (live && data.error) throw Object.assign(new Error(data.error), { status: data.status || 502 });
  if (!res.ok) throw Object.assign(new Error(data.error || `request failed (${res.status})`), { status: res.status });
  if (data.ai && !live) used(String(data.ai));
  return stripFences(String(data.text || ""));
}

/** Reports each AI the server tries, as it happens, and returns the last line: the answer or the error. */
async function readLive(res, used, log) {
  const dec = new TextDecoder();
  let buf = "", last = { error: "No AI could answer right now" };
  const take = (line) => {
    if (!line.trim()) return;
    const ev = JSON.parse(line);
    if (ev.trying) used(ev.trying);
    else if (ev.failed) log(`${ev.failed} did not answer, trying the next AI`);
    else last = ev;
  };
  for await (const chunk of res.body) {
    const lines = (buf + dec.decode(chunk, { stream: true })).split("\n");
    buf = lines.pop();
    lines.forEach(take);
  }
  take(buf);
  return last;
}

const resting = new Map(); // model -> time it may be tried again
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Online AI only. `build(contextLimit)` returns the prompt, so small models get a shorter one.
 *  A busy or limited AI is waited for, up to `rounds` times, before giving up. */
export async function chainGenerate({ chain, system, build, fetchImpl, log = () => {}, asking = () => {}, now = Date.now, sleep = pause, rounds = 3 }) {
  if (!chain.length) throw Object.assign(new Error("No online AI is set up. Sign in with GitHub or add a free key in AI setup."), { fatal: true });
  let limited = false;
  for (let round = 1; ; round++) {
    for (const p of chain) {
      const id = `${p.name}|${p.model}`;
      if ((resting.get(id) || 0) > now()) continue;
      try {
        const prompt = build(p.context);
        if (p.maxPrompt && prompt.length + system.length > p.maxPrompt) continue; // too big for this one, not a failure
        let name = p.name;
        const tell = (ai) => { if (ai !== name) asking(ai); name = ai; };
        if (p.type !== "server") asking(`${p.name} (${p.model})`); // the server names its own model
        const reply = p.type === "gemini" ? await geminiGenerate({ apiKey: p.apiKey, model: p.model, system, prompt, fetchImpl })
          : p.type === "openai" ? await openaiGenerate({ ...p, system, prompt, fetchImpl })
          : await serverGenerate({ url: p.url, prompt, fetchImpl, used: tell, log });
        return { reply, name };
      } catch (e) {
        if (e.status === 429) limited = true;
        // a daily limit does not come back in a minute
        const day = e.status === 429 && /limit/i.test(e.message) && p.type === "server";
        // a wrong key or model will not fix itself soon; a limit or outage will
        resting.set(id, now() + (day || [400, 401, 403, 404].includes(e.status) ? 3600_000 : 60_000));
        log(`${p.name} is not available right now, trying the next AI`);
      }
    }
    const soon = chain.map((p) => (resting.get(`${p.name}|${p.model}`) || 0) - now()).filter((ms) => ms > 0 && ms <= 90_000);
    if (round >= rounds || !soon.length) break;
    log("All free AIs are busy. Waiting a minute, then trying again");
    await sleep(Math.min(...soon));
    for (const p of chain) { const id = `${p.name}|${p.model}`; if ((resting.get(id) || 0) - now() <= 90_000) resting.delete(id); }
  }
  throw Object.assign(new Error("The free online AIs could not help right now. Try again later, check your key in AI setup, or use the master prompt."), { fatal: true, limit: limited });
}
export const restAll = () => resting.clear();
