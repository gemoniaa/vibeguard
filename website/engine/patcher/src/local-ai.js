import { MODELS } from "./hardware.js";

// Local mode: find the user's own Ollama and pick a model, so nothing has to be typed in.

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)$/;
// Ollama "cloud" models run on someone else's servers, so they are never used in local mode.
const CLOUD = /[-:]cloud\b/i;
const PREFERRED = [/qwen.*coder/i, /coder|code/i, /qwen|llama|mistral|gemma|phi|deepseek|gpt-oss/i];

export function ollamaHost() {
  const raw = (process.env.OLLAMA_HOST || "http://127.0.0.1:11434").replace(/\/$/, "");
  const url = new URL(/^https?:\/\//.test(raw) ? raw : `http://${raw}`);
  if (!LOCAL.test(url.hostname)) throw new Error("Local mode only talks to Ollama on this computer. Remove OLLAMA_HOST from .env.");
  return url.origin.replace("0.0.0.0", "127.0.0.1");
}

export function pickModel(models, wanted) {
  const usable = models.filter((m) => !CLOUD.test(m.name) && !m.remote_host && !/embed/i.test(m.name)).map((m) => m.name);
  if (wanted) return usable.find((n) => n === wanted || n === `${wanted}:latest`) || null;
  for (const re of PREFERRED) { const hit = usable.find((n) => re.test(n)); if (hit) return hit; }
  return usable[0] || null;
}

/** { ok, model, message } in words a beginner can act on. */
export async function localStatus(fetchImpl = fetch) {
  let models;
  try {
    const res = await fetchImpl(`${ollamaHost()}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(String(res.status));
    models = (await res.json()).models || [];
  } catch (e) {
    if (/Local mode only/.test(e.message)) return { ok: false, model: null, message: e.message };
    return { ok: false, model: null, message: "Ollama is not running. Open the Ollama app and try again." };
  }
  const wanted = process.env.OLLAMA_MODEL;
  // a model named in .env that is not installed falls back to whatever is
  const model = (wanted && pickModel(models, wanted)) || pickModel(models);
  const downloaded = models.map((m) => m.name).filter((n) => pickModel(models, n) === n);
  if (model) return { ok: true, model, downloaded, message: `Ready. Using ${model} on your computer.` };
  return { ok: false, running: true, model: null, message: "No model is downloaded yet." };
}

/** Download one of our suggested models through Ollama, reporting percent done. */
export async function pullModel(name, onProgress, { fetchImpl = fetch, signal } = {}) {
  if (!MODELS.some((m) => m.name === name)) throw new Error("Unknown model");
  const res = await fetchImpl(`${ollamaHost()}/api/pull`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: name, stream: true }), signal });
  if (!res.ok) throw new Error(`Ollama could not download the model (${res.status}).`);
  const decoder = new TextDecoder();
  let buffer = "", done = false;
  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const ev = JSON.parse(line);
      if (ev.error) throw new Error(ev.error);
      if (ev.status === "success") done = true;
      onProgress({ status: ev.status, percent: ev.total ? Math.floor(((ev.completed || 0) / ev.total) * 100) : null, completed: ev.completed || 0, total: ev.total || 0 });
    }
  }
  if (!done) throw new Error("The download stopped early. Press Download again to continue.");
}
