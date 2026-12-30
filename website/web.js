// The website shows the same screens as the desktop app (the files are copies, see sync.mjs).
// On the desktop those screens talk to a program on your computer. Here this file answers instead.
import { createAccount, SERVER } from "./account.js";

const realFetch = window.fetch.bind(window);
const account = createAccount({
  store: localStorage,
  fetchImpl: realFetch,
  lock: (job) => (navigator.locks ? navigator.locks.request("vg-session", job) : job()),
});

// sign-in happens in this tab, not in a new one that the browser might block
const realOpen = window.open.bind(window);
window.open = (url, ...rest) => (String(url).startsWith(`${SERVER}/auth/`) ? location.assign(url) : realOpen(url, ...rest));

// folders and the AI on your own computer are only in the desktop app
document.querySelector('#agent option[value="ollama"]')?.remove();

const SOON = "This is coming to the website next. For now, use the VibeGuard desktop app.";

// coming back from Google or GitHub
const ready = (async () => {
  const query = new URLSearchParams(location.search);
  if (!query.has("code") && !query.has("error")) return;
  history.replaceState(null, "", "/"); // the one-time code does not stay in the address bar
  if (query.has("code")) await account.finishLogin(query.get("code"));
})().catch(() => {}); // the sign-in screen simply stays

async function me() {
  if (!account.signedIn()) return { signedIn: false };
  try {
    const { username, changeAfter } = await account.profile();
    return { signedIn: true, email: account.email(), username, changeAfter: changeAfter?.toISOString() || "" };
  } catch {
    return account.signedIn() ? { signedIn: true, email: account.email(), username: "", offline: true } : { signedIn: false };
  }
}

const ROUTES = {
  "GET /api/account": me,
  "GET /api/account/usage": () => account.usage(),
  "POST /api/account/login": async ({ provider }) => ({ url: await account.loginUrl(provider, `${location.origin}/`) }),
  "POST /api/account/check": ({ username }) => account.checkUsername(username),
  "POST /api/account/username": async ({ username }) => { await account.setUsername(username); return me(); },
  "POST /api/account/logout": () => { account.logout(); return { signedIn: false }; },
  "POST /api/account/delete": async () => { await account.deleteAccount(); return { signedIn: false, switched: true }; },
  "GET /api/history": async () => ({ scans: account.signedIn() ? (await account.pastChecks().catch(() => [])).map((s) => ({ ...s, elsewhere: true })) : [] }),
  "GET /api/github": () => ({ user: null, pending: null, canSignIn: true }),
  "GET /api/keys": () => ({}),
  "GET /api/starred": () => ({ starred: false }),
  "GET /api/protected": () => ({ on: [], unknown: 0 }),
  "GET /api/fixmate": () => ({ assistants: [], marks: [] }),
};

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

window.fetch = async (input, init = {}) => {
  const url = typeof input === "string" && input.startsWith("/api/") ? new URL(input, location.origin) : null;
  // /api/usage is a real address on this website
  if (!url || url.pathname === "/api/usage") return realFetch(input, init);
  await ready;
  const route = ROUTES[`${init.method || "GET"} ${url.pathname}`];
  if (!route) return json({ error: SOON }, 501);
  try { return json(await route(init.body ? JSON.parse(init.body) : {})); }
  catch (e) { return json({ error: e.message, suggestions: e.suggestions }, 400); }
};
