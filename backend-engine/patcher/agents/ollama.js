import { SYSTEM, buildPrompt, stripFences } from "../src/gemini.js";

const host = () => (process.env.OLLAMA_HOST || "http://127.0.0.1:11434").replace(/\/$/, "");
const model = () => process.env.OLLAMA_MODEL || "qwen2.5-coder:7b";

export default {
  name: "ollama",
  /** The on/off status toggle: is Ollama running and is the model pulled? */
  async status(fetchImpl = fetch) {
    try {
      const res = await fetchImpl(`${host()}/api/tags`, { signal: AbortSignal.timeout(2500) });
      if (!res.ok) return { ok: false, message: `Ollama answered ${res.status}` };
      const names = ((await res.json()).models || []).map((m) => m.name);
      const has = names.some((n) => n === model() || n.split(":")[0] === model());
      return has ? { ok: true, message: `Ollama on, model ${model()} ready` }
                 : { ok: false, message: `Ollama on, but model ${model()} not pulled (run: ollama pull ${model()})` };
    } catch {
      return { ok: false, message: "Ollama is off or not reachable (start it with: ollama serve)" };
    }
  },
  async generate(a, fetchImpl = fetch) {
    let res;
    try {
      res = await fetchImpl(`${host()}/api/generate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: model(), system: SYSTEM, prompt: buildPrompt(a), stream: false, options: { temperature: 0 } }),
        signal: AbortSignal.timeout(300000),
      });
    } catch (e) {
      const err = new Error(`Could not reach Ollama (${e.cause?.code || e.message})`); err.fatal = true; throw err;
    }
    if (!res.ok) { const err = new Error(`Ollama request failed (${res.status})`); err.fatal = res.status === 404; throw err; }
    return stripFences(String((await res.json()).response || ""));
  },
};
