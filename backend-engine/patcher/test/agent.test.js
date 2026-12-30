import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { geminiGenerate, GeminiError, validateRouteSource } from "../src/gemini.js";
import { parseTapDetails, safeEnv } from "../src/verify.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const tpl = (n) => fs.readFileSync(path.resolve(here, "../templates/routes", n), "utf8");

test("Safety: our verified templates pass the AI-output validator", () => {
  for (const n of ["profile.route.js", "invoice.route.js", "checkout.route.js"]) assert.doesNotThrow(() => validateRouteSource(tpl(n)));
});

test("Safety: validator rejects dangerous or unapproved AI output", () => {
  assert.throws(() => validateRouteSource('import cp from "child_process";\nexport async function GET() {}'), /unsafe/);
  assert.throws(() => validateRouteSource('import x from "left-pad";\nexport async function GET() {}'), /unapproved import/);
  assert.throws(() => validateRouteSource("export async function GET() { eval('1') }"), /unsafe/);
  assert.throws(() => validateRouteSource("const a = 1;"), /no route exports/);
});

test("Safety: tests and builds never see API keys or tokens", () => {
  process.env.GEMINI_API_KEY = "secret-1";
  process.env.GITHUB_TOKEN = "secret-2";
  const env = safeEnv({ X: "1" });
  assert.equal(env.GEMINI_API_KEY, undefined);
  assert.equal(env.GITHUB_TOKEN, undefined);
  assert.equal(env.X, "1");
  assert.ok(env.PATH || env.Path);
});

test("Feedback: failing test details keep the message and drop the stack trace", () => {
  const tap = [
    "ok 1 - SEC: fine",
    "not ok 2 - SEC: negative quantity is rejected",
    "  ---",
    "  duration_ms: 1.2",
    "  type: 'test'",
    "  location: '/x/security.test.mjs:1:1'",
    "  failureType: 'testCodeFailure'",
    "  error: |-",
    "    Expected values to be strictly equal:",
    "    ",
    "    200 !== 400",
    "  code: 'ERR_ASSERTION'",
    "  stack: |-",
    "    at file:///x/security.test.mjs:5:3",
    "    at async Test.run",
    "  ...",
    "ok 3 - SEC: other",
  ].join("\n");
  const d = parseTapDetails(tap)["SEC: negative quantity is rejected"];
  assert.match(d, /200 !== 400/);
  assert.match(d, /ERR_ASSERTION/);
  assert.doesNotMatch(d, /security\.test\.mjs/);
  assert.equal(parseTapDetails(tap)["SEC: fine"], undefined);
});

test("Gemini: retries a 429 and then succeeds", async () => {
  process.env.GEMINI_RETRY_MS = "1";
  let n = 0;
  const fetchImpl = async () => (++n === 1
    ? { ok: false, status: 429, text: async () => "slow down" }
    : { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: "export const a = 1;" }] } }] }) });
  const out = await geminiGenerate({ apiKey: "k", model: "m", system: "s", prompt: "p", fetchImpl });
  assert.equal(n, 2);
  assert.match(out, /export const a/);
});

test("Gemini: bad key is a fatal error, a 429 that never clears is not", async () => {
  process.env.GEMINI_RETRY_MS = "1";
  const bad = async () => ({ ok: false, status: 401, text: async () => "API key not valid" });
  await assert.rejects(geminiGenerate({ apiKey: "k", model: "m", system: "s", prompt: "p", fetchImpl: bad }), (e) => e instanceof GeminiError && e.fatal === true);
  const busy = async () => ({ ok: false, status: 429, text: async () => "quota" });
  await assert.rejects(geminiGenerate({ apiKey: "k", model: "m", system: "s", prompt: "p", fetchImpl: busy }), (e) => e.fatal === false && /429/.test(e.message));
});

test("Gemini: retries after a dropped connection (stale socket) and then succeeds", async () => {
  process.env.GEMINI_RETRY_MS = "1";
  let n = 0;
  const fetchImpl = async () => {
    if (++n === 1) throw new TypeError("fetch failed");
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: "export const a = 1;" }] } }] }) };
  };
  const out = await geminiGenerate({ apiKey: "k", model: "m", system: "s", prompt: "p", fetchImpl });
  assert.equal(n, 2);
  assert.match(out, /export const a/);
});
