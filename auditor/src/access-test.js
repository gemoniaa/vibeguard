import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { loadEnv } from "./util.js";

// "cookie:name=value" sends a cookie, anything else is sent as a Bearer token.
const login = (t) => !t ? {} : t.startsWith("cookie:") ? { cookie: t.slice(7) } : { authorization: `Bearer ${t}` };

/** Asks for user A's private pages as user A, as user B and with no login. Reads only (GET). */
export async function accessTest({ base, paths, tokenA, tokenB, allowStaging = false, fetchImpl = fetch }) {
  const origin = new URL(base);
  if (!["localhost", "127.0.0.1"].includes(origin.hostname) && !allowStaging)
    throw new Error("Only localhost is tested. For your own staging site add --staging.");
  const get = async (p, token) => {
    const url = new URL(p, origin);
    if (url.origin !== origin.origin) throw new Error(`Path must stay on ${origin.origin}: ${p}`);
    const r = await fetchImpl(url.href, { redirect: "manual", headers: login(token), signal: AbortSignal.timeout(10000) });
    return { ok: r.status >= 200 && r.status < 300, status: r.status, body: await r.text() };
  };
  const results = [];
  for (const p of paths) {
    const a = await get(p, tokenA);
    if (!a.ok) { results.push({ path: p, result: "NOT TESTED", why: `user A got ${a.status}` }); continue; }
    for (const [who, token] of [["user B", tokenB], ["no login", null]]) {
      const r = await get(p, token);
      const result = !r.ok ? "SAFE" : r.body === a.body ? "LEAK" : "CHECK";
      results.push({ path: p, result, why: `${who} got ${r.status}${result === "LEAK" ? " and the same data" : ""}` });
    }
  }
  return results;
}

/** Sends wrong passwords to a test login and checks that the app starts refusing. */
export async function loginTest({ base, login, allowStaging = false, fetchImpl = fetch, tries = 20 }) {
  const origin = new URL(base);
  if (!["localhost", "127.0.0.1"].includes(origin.hostname) && !allowStaging)
    throw new Error("Only localhost is tested. For your own staging site add --staging.");
  const url = new URL(login.path, origin);
  if (url.origin !== origin.origin) throw new Error(`Path must stay on ${origin.origin}: ${login.path}`);
  let last = 0;
  for (let i = 1; i <= tries; i++) {
    const r = await fetchImpl(url.href, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(10000),
      headers: { "content-type": "application/json" }, body: JSON.stringify(login.body) });
    last = r.status;
    if (r.status === 429 || r.status === 423) return { path: login.path, result: "SAFE", why: `blocked after ${i} tries` };
    if (r.status === 404 || r.status === 405 || r.status >= 500) return { path: login.path, result: "NOT TESTED", why: `got ${r.status}` };
  }
  return { path: login.path, result: "CHECK", why: `${tries} wrong passwords were never blocked (last answer ${last})` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  loadEnv(path.join(repo, ".env"));
  const { VG_USER_A_TOKEN: tokenA, VG_USER_B_TOKEN: tokenB } = process.env;
  try {
    const file = path.join(repo, "access.json");
    if (!fs.existsSync(file)) throw new Error("Copy access.example.json to access.json and edit it.");
    if (paths.length && (!tokenA || !tokenB)) throw new Error("Put VG_USER_A_TOKEN and VG_USER_B_TOKEN in .env (two test accounts).");
    const { base, paths = [], login: loginForm } = JSON.parse(fs.readFileSync(file, "utf8"));
    const results = await accessTest({ base, paths, tokenA, tokenB, allowStaging: process.argv.includes("--staging") });
    if (loginForm) results.push(await loginTest({ base, login: loginForm, allowStaging: process.argv.includes("--staging") }));
    for (const r of results) console.log(`${r.result.padEnd(10)} ${r.path}  (${r.why})`);
    if (results.some((r) => r.result === "LEAK")) process.exitCode = 1;
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
