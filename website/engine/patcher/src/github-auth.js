// "Sign in with GitHub" for the desktop app (GitHub's device flow: no client secret needed).
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
// The app's public client ID. It is not a secret.
const DEFAULT_CLIENT_ID = "Ov23liXMkrKTNbEMMt3t";
export const clientId = () => process.env.GITHUB_CLIENT_ID || DEFAULT_CLIENT_ID;

async function post(url, body, fetchImpl) {
  const res = await fetchImpl(url, { method: "POST", headers: { accept: "application/json", "content-type": "application/json", "user-agent": "vibeguard" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`GitHub did not accept the sign-in (${res.status}). Check that Device Flow is switched on for the app.`);
  return res.json();
}

export async function startLogin(id, fetchImpl = fetch) {
  const d = await post("https://github.com/login/device/code", { client_id: id, scope: "repo workflow" }, fetchImpl);
  if (!d.device_code) throw new Error("GitHub did not give a sign-in code. Check the client ID and that Device Flow is on.");
  return { deviceCode: d.device_code, userCode: d.user_code, url: d.verification_uri, interval: d.interval || 5 };
}

export async function pollLogin(id, deviceCode, fetchImpl = fetch) {
  const d = await post("https://github.com/login/oauth/access_token", { client_id: id, device_code: deviceCode, grant_type: "urn:ietf:params:oauth:grant-type:device_code" }, fetchImpl);
  if (d.access_token) return { token: d.access_token };
  if (d.error === "authorization_pending") return { pending: true };
  if (d.error === "slow_down") return { pending: true, slower: true };
  throw new Error(d.error === "access_denied" ? "Sign-in was cancelled on GitHub." : "The sign-in code expired. Please try again.");
}

async function api(token, route, fetchImpl) {
  const base = (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "");
  const res = await fetchImpl(base + route, { headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "vibeguard" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(res.status === 401 ? "Your GitHub sign-in has ended. Please sign in again." : `GitHub did not answer (${res.status}).`);
  return res.json();
}

export const whoAmI = async (token, fetchImpl = fetch) => (await api(token, "/user", fetchImpl)).login;

/** Projects the person can change, newest first. */
export async function listRepos(token, fetchImpl = fetch) {
  const all = [];
  for (let page = 1; page <= 5; page++) {
    const list = await api(token, `/user/repos?per_page=100&sort=pushed&page=${page}`, fetchImpl);
    all.push(...list);
    if (list.length < 100) break;
  }
  return all.filter((r) => r.permissions?.push && !r.archived).map((r) => r.full_name);
}

// ---------- keeping the sign-in on this computer ----------
const file = () => path.join(process.env.VIBEGUARD_HOME || path.join(os.homedir(), ".vibeguard"), "github.json");
// Windows encrypts it so that only this Windows user can read it.
const windows = async (script, value) => (await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { env: { ...process.env, VG_VALUE: value } })).stdout.trim();

/** Encrypts with Windows when it can. */
export async function protect(plain, encrypt = windows) {
  if (process.platform === "win32") {
    try {
      const value = await encrypt("ConvertTo-SecureString $env:VG_VALUE -AsPlainText -Force | ConvertFrom-SecureString", plain);
      if (value) return { encrypted: true, value };
    } catch { console.log("Windows could not encrypt a saved key; it is kept in your user folder."); }
  }
  return { encrypted: false, value: plain };
}
export const unprotect = async ({ encrypted, value }) => (encrypted
  ? windows("[System.Net.NetworkCredential]::new('', (ConvertTo-SecureString $env:VG_VALUE)).Password", value) : value);

export async function saveLogin(token, user, encrypt = windows) {
  write({ ...(await protect(token, encrypt)), user });
}

/** { token, user }, or { signedOut: true } after Sign out, or null if there never was a sign-in. */
export async function loadLogin() {
  try {
    const { encrypted, value, user, signedOut } = JSON.parse(fs.readFileSync(file(), "utf8"));
    if (signedOut) return { signedOut: true };
    const token = await unprotect({ encrypted, value });
    return token ? { token, user } : null;
  } catch { return null; }
}

const hashOf = (token) => crypto.createHash("sha256").update(token).digest("hex");
const deadHash = () => { try { return JSON.parse(fs.readFileSync(file(), "utf8")).dead; } catch { return undefined; } };

const write = (data) => {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(data), { mode: 0o600 });
};

/**
 * The signed-in state of the app. It lives in the server, so reloading the page changes nothing,
 * and only Sign out (or GitHub ending the sign-in) signs the person out.
 */
export async function createSession({ fetchImpl = fetch, env = process.env } = {}) {
  let user = null, pending = null, error = "", timer = null, stay = true, ended = false;
  const saved = await loadLogin();
  // Only a sign-in made in the app counts. An old key in .env looked like "signed in" but often could not change projects.
  delete env.GITHUB_TOKEN;
  if (saved && !saved.signedOut) { env.GITHUB_TOKEN = saved.token; user = saved.user; }

  const stop = () => { clearTimeout(timer); pending = null; };
  const schedule = () => { clearTimeout(timer); if (pending) { timer = setTimeout(poll, pending.interval * 1000); timer.unref?.(); } };

  async function poll() {
    const mine = pending;
    if (!mine || mine.busy || Date.now() - mine.at < mine.interval * 1000) return schedule(); // GitHub refuses fast asking
    mine.busy = true; mine.at = Date.now();
    try {
      const r = await pollLogin(clientId(), mine.deviceCode, fetchImpl);
      if (pending !== mine) return;
      if (r.token) {
        env.GITHUB_TOKEN = r.token;
        user = await whoAmI(r.token, fetchImpl).catch(() => "your account");
        // without "stay signed in" the key lives only in memory and is gone when the app closes
        if (stay) await saveLogin(r.token, user); else write({ signedOut: true });
        return stop();
      }
      if (r.slower) mine.interval += 5;
    } catch (e) {
      // a broken connection is not a "no": keep waiting unless GitHub said so or the code is too old
      if (/cancelled|expired/.test(e.message) && (/cancelled/.test(e.message) || Date.now() > mine.until)) { error = e.message; return stop(); }
    } finally { mine.busy = false; }
    schedule();
  }

  return {
    async status() {
      const token = env.GITHUB_TOKEN;
      if (token && !token.startsWith("your-") && !pending) {
        try { user = await whoAmI(token, fetchImpl); }
        // an ended sign-in is forgotten and remembered as dead: no red error, only "connect again"
        catch (e) { if (/has ended/.test(e.message)) { user = null; delete env.GITHUB_TOKEN; ended = true; write({ signedOut: true, dead: hashOf(token) }); } }
        // no internet: stay signed in with the name we already know
      }
      return { user: env.GITHUB_TOKEN ? user : null, error, ended: ended && !env.GITHUB_TOKEN, pending: pending && { userCode: pending.userCode, url: pending.url } };
    },
    async login(options = {}) {
      stay = options.stay !== false;
      error = "";
      if (!pending || Date.now() > pending.until) {
        const s = await startLogin(clientId(), fetchImpl);
        pending = { ...s, at: Date.now(), until: Date.now() + 15 * 60000, busy: false };
        schedule();
      }
      return { userCode: pending.userCode, url: pending.url };
    },
    check: poll,
    /** Use the connection saved with the VibeGuard account. */
    async adopt(token, name) {
      if (hashOf(token) === deadHash()) { ended = true; return; } // the account still holds the ended one
      stop(); ended = false; error = ""; env.GITHUB_TOKEN = token; user = name; await saveLogin(token, name); },
    logout() { stop(); user = null; ended = false; error = ""; delete env.GITHUB_TOKEN; write({ signedOut: true }); },
  };
}
