// The same VibeGuard account as the desktop app, from a browser.
// The key is Supabase's public "publishable" key, made to be shipped: the database rules decide
// what each signed-in person may read or change.
export const SERVER = "https://uxuexnydwrahorlwijja.supabase.co";
export const PUBLIC_KEY = "sb_publishable_WFvmQAbE8f9ZTAnSiBSkkg__6KBvRmW";
const SESSION = "vg-session", VERIFIER = "vg-verifier", FLOW = "vg-flow";

const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

export function createAccount({ store, fetchImpl = (...a) => fetch(...a), lock = (job) => job() }) {
  const saved = () => { try { return JSON.parse(store.getItem(SESSION)); } catch { return null; } };
  const logout = () => store.removeItem(SESSION);

  async function call(route, { method = "GET", token, body, headers = {}, base = SERVER } = {}) {
    const res = await fetchImpl(`${base}${route}`, {
      method,
      headers: { apikey: PUBLIC_KEY, "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Error("The account server said no. Please try again."), { status: res.status, code: data?.code });
    return data;
  }

  const keep = (s) => store.setItem(SESSION, JSON.stringify({ id: s.user.id, refresh: s.refresh_token, access: s.access_token, until: Date.now() + (s.expires_in - 60) * 1000 }));

  // the secret half stays in this browser; signing in with GitHub also connects it
  async function prepare(provider, back, flow) {
    const verifier = b64(crypto.getRandomValues(new Uint8Array(48)));
    store.setItem(VERIFIER, verifier);
    store.setItem(FLOW, JSON.stringify(flow));
    const challenge = b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    return new URLSearchParams({ provider, redirect_to: back, code_challenge: challenge, code_challenge_method: "s256", ...(provider === "github" ? { scopes: "repo workflow" } : {}) });
  }

  /** Where to send the browser to sign in. */
  async function loginUrl(provider, back) {
    if (provider !== "google" && provider !== "github") throw new Error("Choose Google or GitHub");
    return `${SERVER}/auth/v1/authorize?${await prepare(provider, back, { github: provider === "github" })}`;
  }

  /** One click on GitHub connects it to the signed-in account. */
  // plain: this GitHub already belongs to another VibeGuard account, so it is not linked,
  // only asked for its key. The signed-in account stays the same.
  async function connectUrl(back, plain) {
    const t = await token();
    const me = await call("/auth/v1/user", { token: t });
    const q = await prepare("github", back, { github: true, connect: true });
    if (plain || me.identities?.some((i) => i.provider === "github")) return `${SERVER}/auth/v1/authorize?${q}`;
    q.set("skip_http_redirect", "true");
    const { url } = await call(`/auth/v1/user/identities/authorize?${q}`, { token: t });
    if (!url?.startsWith("https://")) throw new Error("One-click connect is not available.");
    return url;
  }

  async function finishLogin(code) {
    const verifier = store.getItem(VERIFIER);
    let flow = {};
    try { flow = JSON.parse(store.getItem(FLOW)) || {}; } catch { /* an ordinary sign-in */ }
    if (!verifier || !code) throw new Error("Please sign in again.");
    store.removeItem(VERIFIER);
    store.removeItem(FLOW);
    const session = await call("/auth/v1/token?grant_type=pkce", { method: "POST", body: { auth_code: code, code_verifier: verifier } });
    // connecting GitHub never switches which VibeGuard account is signed in
    if (!flow.connect || !saved() || saved().id === session.user.id) keep(session);
    return { github: (flow.github && session.provider_token) || "" };
  }

  // a refresh token works once, so tabs take turns
  const token = () => lock(async () => {
    const s = saved();
    if (!s) throw new Error("Please sign in again.");
    if (Date.now() < s.until) return s.access;
    try {
      keep(await call("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: s.refresh } }));
    } catch (e) {
      if ([400, 401, 403].includes(e.status)) logout();
      throw e;
    }
    return saved().access;
  });

  async function profile() {
    const rows = await call("/rest/v1/profiles?select=username,username_changed_at", { token: await token() });
    const next = Date.parse(rows[0]?.username_changed_at) + 14 * 86400_000;
    return { username: rows[0]?.username || "", changeAfter: next > Date.now() ? new Date(next) : null };
  }

  async function setUsername(name) {
    const username = String(name || "").trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new Error("Use 3 to 20 letters, numbers or _");
    const t = await token(), headers = { prefer: "return=representation" };
    try {
      const changed = await call(`/rest/v1/profiles?id=eq.${encodeURIComponent(saved().id)}`, { method: "PATCH", token: t, body: { username }, headers });
      if (!changed?.length) await call("/rest/v1/profiles", { method: "POST", token: t, body: { id: saved().id, username }, headers });
    } catch (e) {
      if (e.code === "P0001") throw new Error("You can change your username once in 14 days.");
      if (e.code !== "23505") throw e;
      throw Object.assign(new Error("That username is taken."), { suggestions: await suggest(username, t) });
    }
  }

  const free = (names, t) => call("/rest/v1/rpc/free_usernames", { method: "POST", token: t, body: { p_names: names } });

  async function suggest(username, t) {
    const base = username.slice(0, 15), n = () => 10 + (crypto.getRandomValues(new Uint16Array(1))[0] % 9989);
    const ideas = [`${base}_${n()}`, `${base}${n()}`, `${base}_dev`, `the_${base}`, `${base}_${n()}`];
    return ((await free(ideas, t).catch(() => [])) || []).slice(0, 3);
  }

  async function checkUsername(name) {
    const username = String(name || "").trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return { free: false, reason: "Use 3 to 20 letters, numbers or _" };
    const t = await token();
    return (await free([username], t))?.includes(username) ? { free: true } : { free: false, reason: "That username is taken.", suggestions: await suggest(username, t) };
  }

  async function deleteAccount() {
    await call("/rest/v1/rpc/delete_me", { method: "POST", token: await token(), body: {} });
    logout();
  }

  // only to show it on screen; the server checks the token itself
  const email = () => { try { return JSON.parse(atob(saved().access.split(".")[1].replaceAll("-", "+").replaceAll("_", "/"))).email || ""; } catch { return ""; } };

  const addCheck = async (row) => call("/rest/v1/past_checks", { method: "POST", token: await token(), body: [row], headers: { prefer: "resolution=ignore-duplicates" } });
  const id = () => saved()?.id || "";
  const pastChecks = async () => call("/rest/v1/past_checks?select=id,at,project,total,urgent,gone,fresh&order=at.desc&limit=50", { token: await token() });
  // asked through this website's own address, which passes it on to the server
  const usage = async () => call("/api/usage", { base: "", token: PUBLIC_KEY, headers: { "x-vibeguard-token": await token() } });

  return { signedIn: () => !!saved(), loginUrl, connectUrl, finishLogin, logout, profile, setUsername, checkUsername, deleteAccount, email, id, pass: token, addCheck, pastChecks, usage };
}
