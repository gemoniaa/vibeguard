// VibeGuard account: sign in with Google or GitHub (in the normal browser) and pick a username.
// The key below is Supabase's public "publishable" key, made to be shipped inside apps: the
// database rules decide what each signed-in person may touch. It is not a secret key.
import { deviceId } from "./device.js";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { protect, unprotect } from "./github-auth.js";

const URL_ = () => process.env.VIBEGUARD_AUTH_URL || "https://uxuexnydwrahorlwijja.supabase.co";
const PUBLIC_KEY = "sb_publishable_WFvmQAbE8f9ZTAnSiBSkkg__6KBvRmW";
export const PROVIDERS = ["google", "github"];
const file = () => path.join(process.env.VIBEGUARD_HOME || path.join(os.homedir(), ".vibeguard"), "account.json");
let verifier = "", flow = {}, access = { token: "", until: 0 };

async function call(route, { method = "GET", token, body, headers = {}, fetchImpl = fetch } = {}) {
  const res = await fetchImpl(`${URL_()}${route}`, {
    method,
    headers: { apikey: PUBLIC_KEY, "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error("The account server said no. Please try again."), { status: res.status, code: data?.code });
  return data;
}

/** The address to open in the browser. The secret half (verifier) never leaves this computer. */
export function loginUrl(provider, back) {
  if (!PROVIDERS.includes(provider)) throw new Error("Choose Google or GitHub");
  verifier = crypto.randomBytes(48).toString("base64url");
  flow = { github: provider === "github" };
  return `${URL_()}/auth/v1/authorize?${ask(provider, back)}`;
}

// signing in with GitHub also connects it, so there is nothing more to do
const ask = (provider, back) => new URLSearchParams({ provider, redirect_to: back, code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "s256", ...(provider === "github" ? { scopes: "repo workflow" } : {}) });

/** One click on GitHub connects it to the signed-in account. */
// plain: this GitHub already belongs to another VibeGuard account, so it is not linked,
// only asked for its key. The signed-in account stays the same.
export async function connectUrl(back, fetchImpl, plain) {
  const t = await token(fetchImpl);
  const me = await call("/auth/v1/user", { token: t, fetchImpl });
  verifier = crypto.randomBytes(48).toString("base64url");
  flow = { github: true, connect: true };
  if (plain || me.identities?.some((i) => i.provider === "github")) return `${URL_()}/auth/v1/authorize?${ask("github", back)}`;
  const q = ask("github", back);
  q.set("skip_http_redirect", "true");
  const { url } = await call(`/auth/v1/user/identities/authorize?${q}`, { token: t, fetchImpl });
  if (!url?.startsWith("https://")) throw new Error("One-click connect is not available.");
  return url;
}

async function keep(session) {
  access = { token: session.access_token, until: Date.now() + (session.expires_in - 60) * 1000 };
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify({ id: session.user.id, email: session.user.email || "", refresh: await protect(session.refresh_token) }), { mode: 0o600 });
}

export async function finishLogin(code, fetchImpl) {
  if (!verifier || !code) throw new Error("Start the sign-in from VibeGuard again.");
  const session = await call("/auth/v1/token?grant_type=pkce", { method: "POST", body: { auth_code: code, code_verifier: verifier }, fetchImpl });
  verifier = "";
  // connecting GitHub never switches which VibeGuard account is signed in
  if (!flow.connect || !saved() || saved().id === session.user.id) await keep(session);
  return { github: (flow.github && session.provider_token) || "" };
}

const saved = () => { try { return JSON.parse(fs.readFileSync(file(), "utf8")); } catch { return null; } };
export function logout() { fs.rmSync(file(), { force: true }); access = { token: "", until: 0 }; }

let renewing = null;
async function token(fetchImpl) {
  if (access.token && Date.now() < access.until) return access.token;
  // a refresh token works once, so two requests must share one renewal
  renewing ??= (async () => {
    const s = saved();
    try {
      await keep(await call("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: await unprotect(s.refresh) }, fetchImpl }));
    } catch (e) {
      if (e.status === 400 || e.status === 401 || e.status === 403) logout(); // ended for good; offline is not
      throw e;
    }
  })().finally(() => (renewing = null));
  await renewing;
  return access.token;
}

export async function status(fetchImpl) {
  if (!saved()) return { signedIn: false };
  try {
    const t = await token(fetchImpl);
    const rows = await call("/rest/v1/profiles?select=username,username_changed_at", { token: t, fetchImpl });
    const username = rows[0]?.username || "";
    fs.writeFileSync(file(), JSON.stringify({ ...saved(), username }), { mode: 0o600 }); // to greet them when offline
    const next = Date.parse(rows[0]?.username_changed_at) + 14 * 86400_000;
    return { signedIn: true, id: saved().id, email: saved().email, username, changeAfter: next > Date.now() ? new Date(next).toISOString() : "" };
  } catch (e) {
    const s = saved();
    return s ? { signedIn: true, id: s.id, email: s.email, username: s.username || "", offline: true } : { signedIn: false };
  }
}

export const currentId = () => { const id = saved()?.id; return /^[\w-]{1,64}$/.test(id || "") ? id : ""; };

/** Which account this computer's GitHub sign-in and AI keys belong to. */
const ownerFile = () => path.join(path.dirname(file()), "owner.json");
export function claim(id) {
  let before = null;
  try { before = JSON.parse(fs.readFileSync(ownerFile(), "utf8")).id; } catch { /* nobody yet */ }
  if (before === id) return { changed: false, other: false };
  fs.mkdirSync(path.dirname(ownerFile()), { recursive: true });
  fs.writeFileSync(ownerFile(), JSON.stringify({ id }), { mode: 0o600 });
  return { changed: true, other: before !== null };
}

export async function setUsername(name, fetchImpl) {
  const username = String(name || "").trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new Error("Use 3 to 20 letters, numbers or _");
  if (!saved()) throw new Error("Sign in first");
  const t = await token(fetchImpl), headers = { prefer: "return=representation" };
  try {
    // only the username column can be changed; a first username is a plain insert
    const changed = await call(`/rest/v1/profiles?id=eq.${saved().id}`, { method: "PATCH", token: t, fetchImpl, body: { username }, headers });
    if (!changed?.length) await call("/rest/v1/profiles", { method: "POST", token: t, fetchImpl, body: { id: saved().id, username }, headers });
  } catch (e) {
    if (e.code === "P0001") throw new Error("You can change your username once in 14 days.");
    if (e.code !== "23505") throw e;
    throw Object.assign(new Error("That username is taken."), { suggestions: await suggest(username, t, fetchImpl) });
  }
}

async function suggest(username, t, fetchImpl) {
  const base = username.slice(0, 15), n = () => crypto.randomInt(10, 9999);
  const ideas = [`${base}_${n()}`, `${base}${n()}`, `${base}_dev`, `the_${base}`, `${base}_${n()}`];
  const free = await call("/rest/v1/rpc/free_usernames", { method: "POST", token: t, fetchImpl, body: { p_names: ideas } }).catch(() => []);
  return (free || []).slice(0, 3);
}

/** Is this name free? Asked while the person types. */
export async function checkUsername(name, fetchImpl) {
  const username = String(name || "").trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return { free: false, reason: "Use 3 to 20 letters, numbers or _" };
  if (!saved()) throw new Error("Sign in first");
  const t = await token(fetchImpl);
  const free = await call("/rest/v1/rpc/free_usernames", { method: "POST", token: t, fetchImpl, body: { p_names: [username] } });
  return free?.includes(username) ? { free: true } : { free: false, reason: "That username is taken.", suggestions: await suggest(username, t, fetchImpl) };
}

/** Removes the account on the server for good. The caller clears what this computer kept. */
export async function deleteAccount(fetchImpl) {
  if (!saved()) throw new Error("Sign in first");
  await call("/rest/v1/rpc/delete_me", { method: "POST", token: await token(fetchImpl), fetchImpl, body: {} });
  logout();
  fs.rmSync(ownerFile(), { force: true });
}

// ---------- the GitHub connection that belongs to the account ----------
const vault = async (method, body, fetchImpl) => call("/functions/v1/github-link", { method, body, fetchImpl, token: await token(fetchImpl) });
export const vaultDelete = (fetchImpl) => vault("DELETE", undefined, fetchImpl);
const hashOf = (t) => (t ? crypto.createHash("sha256").update(t).digest("hex") : "");
const owner = () => { try { return JSON.parse(fs.readFileSync(ownerFile(), "utf8")); } catch { return {}; } };
export const isSynced = (t) => owner().synced === hashOf(t);
export function setSynced(t) {
  fs.mkdirSync(path.dirname(ownerFile()), { recursive: true });
  fs.writeFileSync(ownerFile(), JSON.stringify({ ...owner(), synced: hashOf(t) }), { mode: 0o600 });
}

/**
 * Makes this computer and the account agree. `local` is the GitHub token saved here, or "".
 * A connection made here goes up; one changed or removed on another device comes down.
 */
export async function syncGithub({ local, session, fetchImpl }) {
  if (!saved()) return;
  const { link } = await vault("GET", undefined, fetchImpl);
  const up = async () => {
    try { await vault("PUT", { token: local }, fetchImpl); setSynced(local); }
    catch (e) {
      if (e.status !== 409) throw e;
      session.logout(); // it belongs to another account until the person moves it
      setSynced("");
      return { conflict: true };
    }
  };
  if (local && link?.token === local) return link.stale ? up() : setSynced(local);
  if (local && !isSynced(local)) return up(); // connected on this computer just now
  if (link) { await session.adopt(link.token, link.login); return setSynced(link.token); }
  if (local) { session.logout(); setSynced(""); } // disconnected on another device
}

/** The person said yes: this GitHub leaves the other account and joins this one. */
export async function moveGithub({ token: github, name, session, fetchImpl }) {
  await vault("PUT", { token: github, move: true }, fetchImpl);
  await session.adopt(github, name);
  setSynced(github);
}

/** The pass for the shared AI, or "" when signed out or offline. */
export const accessToken = async (fetchImpl) => (saved() ? token(fetchImpl).catch(() => "") : "");
export async function usage(fetchImpl = fetch) {
  return call("/functions/v1/ai", { token: PUBLIC_KEY, fetchImpl, headers: { "x-vibeguard-token": await token(fetchImpl), "x-vibeguard-device": deviceId() } });
}

/** Sends this computer's check summaries to the account and returns every device's, newest first.
 *  Signed out or offline: only what was given. */
export async function syncChecks(local, fetchImpl) {
  if (!saved()) return local;
  try {
    const t = await token(fetchImpl);
    const rows = local.map(({ id, at, project, total, urgent, gone, fresh }) => ({ id, at, project: String(project).slice(0, 200), total, urgent, gone, fresh }));
    if (rows.length) await call("/rest/v1/past_checks", { method: "POST", token: t, fetchImpl, body: rows, headers: { prefer: "resolution=ignore-duplicates" } });
    const all = await call("/rest/v1/past_checks?select=id,at,project,total,urgent,gone,fresh&order=at.desc&limit=50", { token: t, fetchImpl });
    const here = new Set(local.map((s) => s.id));
    return all.map((s) => ({ ...s, elsewhere: !here.has(s.id) }));
  } catch { return local; }
}
