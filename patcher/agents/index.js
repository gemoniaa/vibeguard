import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rewriteRoute, validateRouteSource } from "../src/gemini.js";
import ollama from "./ollama.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const AGENT_NAMES = ["gemini", "ollama", "teammate"];

function geminiAgent() {
  const config = { apiKey: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite" };
  return {
    name: "gemini",
    label: `Gemini ${config.model}`,
    async status() {
      const ok = !!config.apiKey && !config.apiKey.startsWith("your-");
      return { ok, message: ok ? `key set, model ${config.model}` : "GEMINI_API_KEY missing in .env" };
    },
    generate: (a) => rewriteRoute({ ...a, config }), // already validated
  };
}

/** Wraps any agent: output is ALWAYS validated before it can touch disk. */
function guard(agent, label) {
  return {
    name: agent.name,
    label: label || agent.label || agent.name,
    status: agent.status ? () => agent.status() : async () => ({ ok: true, message: "no status check provided" }),
    async generate(a) {
      const out = await agent.generate(a);
      if (typeof out !== "string") throw new Error("agent did not return file text");
      return validateRouteSource(out.endsWith("\n") ? out : out + "\n");
    },
  };
}

/** Returns a guarded agent, or throws a clear Error for an unknown / missing one. */
export async function loadAgent(name) {
  if (name === "gemini") return guard(geminiAgent());
  if (name === "ollama") return guard(ollama, `Ollama ${process.env.OLLAMA_MODEL || "qwen2.5-coder:7b"} (local)`);
  if (name === "teammate") {
    const mod = await import(pathToFileURL(path.join(here, "teammate/agent.js")).href);
    const a = mod.default;
    if (!a || typeof a.generate !== "function") throw new Error("agents/teammate/agent.js must export default { generate() }");
    return guard({ ...a, placeholder: undefined }, `${a.name || "teammate"} agent`);
  }
  throw new Error(`Unknown agent "${name}". Choose one of: ${AGENT_NAMES.join(", ")}`);
}

export async function allStatus() {
  const rows = [];
  for (const n of AGENT_NAMES) {
    try { rows.push({ name: n, ...(await (await loadAgent(n)).status()) }); }
    catch (e) { rows.push({ name: n, ok: false, message: e.message }); }
  }
  return rows;
}
