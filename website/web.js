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
// here the GitHub connection is always saved with your account, until you disconnect it
document.getElementById("stay")?.closest("label").setAttribute("hidden", "");

const PUBLIC = { "content-type": "application/json", "x-vibeguard": "1" };
const SOON = "This is coming to the website next. For now, use the VibeGuard desktop app.";

const CODE_ONLY = "vg-code-connect";
let pending = null, signInError = "", conflict = null, leftPrompts = {};

// coming back from Google or GitHub
const ready = (async () => {
  const query = new URLSearchParams(location.search);
  if (!query.has("code") && !query.has("error")) return;
  history.replaceState(null, "", "/"); // the one-time code does not stay in the address bar
  // this GitHub belongs to another VibeGuard account: ask GitHub again, without linking it
  if (query.get("error_code") === "identity_already_exists") {
    try { return location.assign(await account.connectUrl(`${location.origin}/`, true)); }
    catch { /* the code below still works */ }
  }
  // one click is not possible for this person: the next try shows a code instead
  if (/identity|linking/.test(query.get("error_code") || "")) {
    localStorage.setItem(CODE_ONLY, "1");
    signInError = "Press Connect GitHub again.";
  }
  if (!query.has("code")) return;
  const { github: token } = await account.finishLogin(query.get("code"));
  if (!token) return;
  const answer = await gh("save", { token });
  if (answer.conflict) conflict = { name: answer.conflict, token: answer.token };
  localStorage.removeItem(CODE_ONLY);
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

// ---------- GitHub ----------
async function server(path, body) {
  const res = await realFetch(path, { method: "POST", headers: { ...PUBLIC, authorization: `Bearer ${await account.pass()}` }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}
const gh = (action, more = {}) => server("/api/github", { action, ...more });

async function poll() {
  const mine = pending;
  if (!mine || mine.busy || Date.now() - mine.at < mine.interval * 1000) return;
  mine.busy = true;
  mine.at = Date.now();
  try {
    const r = await gh("poll", { deviceCode: mine.deviceCode });
    if (pending !== mine) return;
    if (r.slower) mine.interval += 5;
    if (r.pending) return;
    if (r.conflict) conflict = { name: r.conflict, token: r.token };
    pending = null;
  } catch (e) {
    // a broken connection is not a "no": keep waiting until the code is too old
    if (/cancelled|expired/.test(e.message) || Date.now() > mine.until) { signInError = e.message; pending = null; }
  } finally { mine.busy = false; }
}

async function githubState() {
  if (!account.signedIn()) return { user: null, pending: null, canSignIn: true };
  await poll();
  const { user, ended } = pending ? { user: null } : await gh("status");
  return { user, ended, canSignIn: true, error: signInError, conflict: conflict?.name || null, pending: pending && { userCode: pending.userCode, url: pending.url } };
}

// ---------- what this browser remembers ----------
const kept = (name) => `vg-${name}:${account.id()}`;
const load = (name) => { try { return JSON.parse(localStorage.getItem(kept(name))) || []; } catch { return []; } };
function keep(name, list) {
  try { localStorage.setItem(kept(name), JSON.stringify(list)); } catch { /* storage full: only the list on this computer is shorter */ }
}
const forget = () => { for (const name of ["history", "marks", "ai-keys"]) localStorage.removeItem(kept(name)); };
// what "Copy fix prompt" needs, kept for a reload of this tab
const CHECK_KEY = "vg-last-check";
let lastCheck = null;
try { lastCheck = JSON.parse(sessionStorage.getItem(CHECK_KEY)); } catch { /* nothing kept */ }

async function saveCheck(report, extra) {
  lastCheck = extra;
  try { sessionStorage.setItem(CHECK_KEY, JSON.stringify({ assistants: extra.assistants, marks: extra.marks, prompts: extra.prompts })); } catch { /* storage full */ }
  const { entry, html } = extra;
  keep("history", [{ ...entry, html }, ...load("history")].slice(0, 10));
  await account.addCheck({ id: entry.id, at: entry.at, project: entry.project.slice(0, 200), total: entry.summary.total, urgent: entry.summary.CRITICAL, gone: entry.gone, fresh: entry.fresh }).catch(() => {});
}

/** Passes the server's progress on to the screen and keeps the result for Past checks. */
function watch(stream) {
  const dec = new TextDecoder(), enc = new TextEncoder();
  let buf = "";
  return stream.pipeThrough(new TransformStream({
    async transform(chunk, out) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) > -1) {
        const block = buf.slice(0, i + 2);
        buf = buf.slice(i + 2);
        if (block.startsWith('data: {"type":"report"')) {
          const { report, extra } = JSON.parse(block.slice(6));
          await saveCheck(report, extra);
        }
        out.enqueue(enc.encode(block));
      }
    },
  }));
}

async function audit({ mode, repo }, signal) {
  const project = mode === "repo" ? repo : "demo-app";
  const last = load("history").find((e) => e.project === project);
  const res = await realFetch("/api/check", {
    method: "POST", signal, headers: { ...PUBLIC, authorization: `Bearer ${await account.pass()}` },
    body: JSON.stringify({ mode, repo, last: last && { project, summary: last.summary, findings: last.findings }, marks: load("marks") }),
  });
  if (!res.ok) return res;
  return new Response(watch(res.body), { status: res.status, headers: res.headers });
}

/** One random id per browser, so several accounts in it share one free limit. */
function device() {
  let id = localStorage.getItem("vg-device");
  if (!id) localStorage.setItem("vg-device", id = crypto.randomUUID());
  return id;
}

/** The person's own AI keys stay in this browser and go along only when they fix or protect. */
const myKeys = () => { try { return JSON.parse(localStorage.getItem(kept("ai-keys"))) || {}; } catch { return {}; } };
const savedKeys = () => (account.signedIn() ? Object.fromEntries(Object.keys(myKeys()).map((n) => [n, true])) : {});
function saveKey({ name, value }) {
  if (!["GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY"].includes(name)) throw new Error("Unknown key");
  if (!/^[\w.\-]{10,300}$/.test(value || "")) throw new Error("That does not look like a key. Copy the whole key and paste it again.");
  localStorage.setItem(kept("ai-keys"), JSON.stringify({ ...myKeys(), [name]: value }));
  return savedKeys();
}

async function patch({ mode, repo }, signal) {
  leftPrompts = {};
  const res = await realFetch("/api/fix", {
    signal,
    method: "POST", headers: { ...PUBLIC, authorization: `Bearer ${await account.pass()}` },
    body: JSON.stringify({ mode, repo, device: device(), keys: myKeys() }),
  });
  if (!res.ok) return res;
  // the prompts for what is left stay here, for the "copy prompt" button
  const [screen, mine] = res.body.tee();
  (async () => {
    for (const block of (await new Response(mine).text()).split("\n\n")) {
      if (/^data: \{"type":"(fix-result|patch-report)"/.test(block)) leftPrompts = JSON.parse(block.slice(6)).prompts || {};
    }
  })().catch(() => {});
  return new Response(screen, { status: res.status, headers: res.headers });
}

const guard = (action, more) => server("/api/protect", { action, ...more });

async function history_() {
  if (!account.signedIn()) return { scans: [] };
  const here = load("history");
  const rows = await account.pastChecks().catch(() => here.map((e) => ({ ...e, total: e.summary.total, urgent: e.summary.CRITICAL })));
  const ids = new Set(here.map((e) => e.id));
  return { scans: rows.map((s) => ({ ...s, elsewhere: !ids.has(s.id) })) };
}

// the report is saved in this browser, so "Download report" is made here
document.addEventListener("click", (event) => {
  const link = event.target.closest?.('a[href^="/api/report/"], a[href^="blob:"][data-report]');
  if (!link) return;
  const id = link.getAttribute("href").startsWith("blob:") ? link.dataset.report : link.getAttribute("href").split("/").pop();
  const scan = load("history").find((e) => e.id === id);
  event.preventDefault();
  if (!scan) return;
  const url = URL.createObjectURL(new Blob([scan.html], { type: "text/html" }));
  Object.assign(document.createElement("a"), { href: url, download: `vibeguard-report-${scan.at.slice(0, 10)}.html` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

/** Copy fix prompt: written by the server during the check, addressed to the chosen AI tool here. */
function fixPrompt({ action, id, assistant }) {
  const assistants = lastCheck?.assistants || [];
  if (action === "status") return { assistants, marks: lastCheck?.marks || [] };
  const item = lastCheck?.prompts[id];
  if (!item) throw new Error("Check your app again first.");
  if (action === "mark") {
    keep("marks", [...load("marks").filter((m) => m.project !== item.record.project || m.key !== item.record.key), item.record].slice(-200));
    return { ok: true };
  }
  const to = assistants.find((a) => a.id === assistant), other = assistants.find((a) => a.id === "other");
  const prompt = to && other ? item.prompt.replace(`(Prompt prepared for ${other.label}.)`, () => `(Prompt prepared for ${to.label}.)`).replace(other.note, () => to.note) : item.prompt;
  return { prompt };
}

const ROUTES = {
  "GET /api/account": me,
  "GET /api/account/usage": () => account.usage(),
  "POST /api/account/login": async ({ provider }) => ({ url: await account.loginUrl(provider, `${location.origin}/`) }),
  "POST /api/account/check": ({ username }) => account.checkUsername(username),
  "POST /api/account/username": async ({ username }) => { await account.setUsername(username); return me(); },
  "POST /api/account/logout": () => { account.logout(); pending = conflict = lastCheck = null; return { signedIn: false }; },
  "POST /api/account/delete": async () => { forget(); await account.deleteAccount(); return { signedIn: false, switched: true }; },
  "GET /api/history": history_,
  "GET /api/github": githubState,
  "POST /api/github/login": async () => {
    signInError = "";
    if (!localStorage.getItem(CODE_ONLY)) {
      try { location.assign(await account.connectUrl(`${location.origin}/`)); return {}; }
      catch { localStorage.setItem(CODE_ONLY, "1"); }
    }
    if (!pending || Date.now() > pending.until) {
      const s = await gh("start");
      pending = { ...s, at: Date.now(), until: Date.now() + 15 * 60000 };
    }
    return { userCode: pending.userCode, url: pending.url };
  },
  "POST /api/github/check-now": async () => { await poll(); return {}; },
  "POST /api/github/logout": async () => { pending = null; await gh("disconnect"); return {}; },
  "POST /api/github/move": async () => { await gh("move", { token: conflict?.token }); conflict = null; return {}; },
  "POST /api/github/keep": () => { conflict = null; return {}; },
  "POST /api/github/repos": () => gh("repos"),
  "GET /api/keys": savedKeys,
  "POST /api/keys": saveKey,
  "GET /api/starred": () => ({ starred: false }),
  "POST /api/fixmate": fixPrompt,
  "POST /api/left-prompt": ({ assistant }) => {
    const prompt = leftPrompts[assistant] || leftPrompts.other;
    if (!prompt) throw new Error("There is nothing left to fix.");
    return { prompt };
  },
  "GET /api/protected": () => guard("list"),
  "GET /api/fixes": (body, url) => guard("fixes", { repo: url.searchParams.get("repo") }),
  "POST /api/accept": (body) => guard("accept", body),
  "POST /api/undo": (body) => guard("undo", body),
  "POST /api/finish": (body) => guard("finish", body),
  "POST /api/protect": (body) => guard("protect", { ...body, keys: myKeys() }),
};

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

window.fetch = async (input, init = {}) => {
  const url = typeof input === "string" && input.startsWith("/api/") ? new URL(input, location.origin) : null;
  // /api/usage is a real address on this website
  if (!url || url.pathname === "/api/usage") return realFetch(input, init);
  await ready;
  const stream = { "/api/audit": audit, "/api/patch": patch }[url.pathname];
  if (stream) {
    try { return await stream(JSON.parse(init.body), init.signal); } catch (e) { return json({ error: e.message }, 400); }
  }
  const route = ROUTES[`${init.method || "GET"} ${url.pathname}`];
  if (!route) return json({ error: SOON }, 501);
  try { return json(await route(init.body ? JSON.parse(init.body) : {}, url)); }
  catch (e) { return json({ error: e.message, suggestions: e.suggestions }, 400); }
};

// ---------- the desktop app ----------
// The button appears only when an installer has really been published, so it can never be a dead link.
realFetch("https://api.github.com/repos/gemoniaa/vibeguard/releases/latest")
  .then((r) => (r.ok ? r.json() : null))
  .then((release) => {
    const file = release?.assets?.find((a) => a.name === "VibeGuard-Setup.exe");
    const home = document.getElementById("view-home");
    if (!file || !home) return;
    const link = Object.assign(document.createElement("a"), { className: "small", textContent: "Download the desktop app for Windows",
      href: "https://github.com/gemoniaa/vibeguard/releases/latest/download/VibeGuard-Setup.exe" });
    home.append(link);
  })
  .catch(() => {});
