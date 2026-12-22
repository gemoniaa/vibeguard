const DEFAULT_BASE = "https://generativelanguage.googleapis.com";
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);
const FATAL_STATUS = new Set([400, 401, 403, 404]); // bad key / model / request: retrying cannot help
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class GeminiError extends Error {
  constructor(message, status, fatal) {
    super(message);
    this.status = status;
    this.fatal = fatal;
  }
}

export function stripFences(text) {
  const m = text.match(/```[a-zA-Z]*\n([\s\S]*?)```/);
  return (m ? m[1] : text).trim() + "\n";
}

/** Calls the Gemini REST API. The key is only sent as a header, never logged. */
export async function geminiGenerate({ apiKey, model, system, prompt, base, fetchImpl = fetch }) {
  if (!apiKey) throw new GeminiError("GEMINI_API_KEY is not set", 0, true);
  const root = base || process.env.GEMINI_API_BASE || DEFAULT_BASE;
  const url = `${root}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0 },
  });

  let res;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body,
        signal: AbortSignal.timeout(90000),
      });
    } catch (e) {
      // e.g. a stale keep-alive socket after a long build: a fresh attempt opens a new connection
      if (attempt < 2) { await sleep(Math.min(Number(process.env.GEMINI_RETRY_MS || 15000), 1500)); continue; }
      throw new GeminiError(`Could not reach Gemini (${e.cause?.code || e.message})`, 0, false);
    }
    if (res.ok) break;
    // Free-tier keys hit 429 often: wait and retry a couple of times.
    if (RETRY_STATUS.has(res.status) && attempt < 2) {
      await sleep(Number(process.env.GEMINI_RETRY_MS || 15000));
      continue;
    }
    const detail = (await res.text()).slice(0, 200);
    const hint = res.status === 404 ? " (check GEMINI_MODEL in .env)" : res.status === 429 ? " (free-tier limit reached, wait a minute and retry)" : "";
    throw new GeminiError(`Gemini request failed (${res.status}): ${detail}${hint}`, res.status, FATAL_STATUS.has(res.status));
  }
  const json = await res.json();
  const text = (json?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
  if (!text.trim()) throw new GeminiError("Gemini returned an empty response", 200, false);
  return stripFences(text);
}

// AI-written code is never trusted: reject obviously dangerous output before it touches disk.
const UNSAFE = [/child_process/, /\beval\s*\(/, /new\s+Function\s*\(/, /node:fs|from\s+["']fs["']|\brequire\s*\(/, /process\.exit/, /node:net|node:http|node:https/];
const ALLOWED_MODULES = new Set(["next/server", "zod"]);

export function validateRouteSource(src) {
  if (!/export\s+(async\s+)?function|export\s+const/.test(src)) throw new Error("output has no route exports");
  for (const re of UNSAFE) if (re.test(src)) throw new Error(`rejected unsafe code (${re})`);
  for (const m of src.matchAll(/from\s+["']([^"']+)["']/g)) {
    const mod = m[1];
    if (!mod.startsWith("@/") && !mod.startsWith(".") && !ALLOWED_MODULES.has(mod)) throw new Error(`rejected unapproved import "${mod}"`);
  }
  return src;
}

export const SYSTEM = `You are a senior application-security engineer fixing a Next.js + Supabase API route.
Return ONLY the complete new file contents. No markdown fences, no commentary.
Rules:
- Keep the same exported handler names and keep importing { adminClient, getUser } from "@/lib/supabase".
- Use zod ("import { z } from \\"zod\\"") for strict input validation / field allow-lists.
- 401 when unauthenticated, 400 for invalid input, 403 when the record belongs to another user.
- Never write raw request bodies to the database. Never allow role / is_admin to be set by clients.
- Prices and totals must be read from the database on the server, never from the client.
- Quantities must be integers between 1 and 100.
- Do not add dependencies other than zod. Do not change unrelated behaviour.
- If verification output is provided, read the exact error text, find the root cause, and fix it. Do not repeat the previous mistake.`;

export function buildPrompt({ file, source, findings, feedback, previous }) {
  const list = findings.map((f) => `- [${f.severity}] ${f.title} (line ${f.line}). Fix: ${f.fix}`).join("\n");
  return [
    `File: ${file}`,
    `Security findings to fix:\n${list}`,
    `Original file:\n${source}`,
    previous ? `Your previous version of this file (it did NOT pass verification):\n${previous}` : "",
    feedback ? `Verification output (exact errors). Diagnose what broke, then return the corrected COMPLETE file:\n${feedback}` : "",
  ].filter(Boolean).join("\n\n");
}

/** `previous` = your last (failed) version of this file; `feedback` = exact build/test errors. */
export async function rewriteRoute({ file, source, findings, feedback, previous, config, fetchImpl }) {
  const prompt = buildPrompt({ file, source, findings, feedback, previous });
  const out = await geminiGenerate({ ...config, system: SYSTEM, prompt, fetchImpl });
  return validateRouteSource(out);
}
