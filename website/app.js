import { createAccount } from "./account.js";

const account = createAccount({
  store: localStorage,
  lock: (job) => (navigator.locks ? navigator.locks.request("vg-session", job) : job()),
});
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const DAY = { day: "numeric", month: "long", year: "numeric" };
// only our own sentences reach the screen
const plain = (e) => (/^(Please|Use|You can|That|Choose)/.test(e?.message) ? e.message : "Something went wrong. Check your internet and try again.");
const fail = (e) => { $("error").textContent = e ? plain(e) : ""; $("error").hidden = !e; };

function show(view) {
  for (const id of ["out", "name", "home"]) $(id).hidden = id !== view;
  $("logout").hidden = view === "out";
}

async function home() {
  if (!account.signedIn()) return show("out");
  const me = await account.profile();
  if (!me.username) return show("name");
  show("home");
  $("hello").textContent = `Hi, ${me.username}!`;
  $("name-change").hidden = !!me.changeAfter;
  $("name-wait").textContent = me.changeAfter ? `You can change your username again on ${me.changeAfter.toLocaleDateString("en-IN", DAY)}.` : "";

  account.usage()
    .then(({ used, limit }) => ($("usage").textContent = `${used} of ${limit} free AI requests used today.`))
    .catch(() => ($("usage").textContent = "Your usage could not be loaded right now."));
  account.pastChecks()
    .then((rows) => $("checks").replaceChildren(...(rows.length ? rows.map((c) => el("li", {},
      el("b", { textContent: c.project }),
      el("span", { textContent: `${new Date(c.at).toLocaleDateString("en-IN", DAY)} · ${c.total} ${c.total === 1 ? "problem" : "problems"}, ${c.urgent} urgent` })))
      : [el("li", { textContent: "No checks yet. Run one in the VibeGuard app and it will show here." })])))
    .catch(() => $("checks").replaceChildren(el("li", { textContent: "Your past checks could not be loaded right now." })));
}

async function download() {
  try {
    const release = await (await fetch("https://api.github.com/repos/gemoniaa/vibeguard/releases/latest")).json();
    const file = release.assets?.find((a) => a.name.endsWith(".exe"));
    if (!file?.browser_download_url.startsWith("https://github.com/gemoniaa/vibeguard/")) return;
    for (const link of document.querySelectorAll("[data-download]")) {
      link.href = file.browser_download_url;
      link.hidden = false;
    }
    for (const note of document.querySelectorAll("[data-soon]")) note.hidden = true;
  } catch { /* the "coming soon" line stays */ }
}

for (const button of document.querySelectorAll("[data-provider]")) {
  button.addEventListener("click", async () => {
    try { location.assign(await account.loginUrl(button.dataset.provider, `${location.origin}/`)); } catch (e) { fail(e); }
  });
}
for (const form of document.querySelectorAll("form[data-username]")) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    fail();
    try { await account.setUsername(form.elements.username.value); form.reset(); await home(); } catch (e) { fail(e); }
  });
}
$("logout").addEventListener("click", () => { account.logout(); location.assign("/"); });

async function start() {
  const query = new URLSearchParams(location.search);
  if (query.has("code") || query.has("error")) {
    history.replaceState(null, "", "/"); // the one-time code does not stay in the address bar
    if (query.has("code")) await account.finishLogin(query.get("code"));
    else fail(new Error("Please try signing in again."));
  }
  await home();
}
download();
start().catch((e) => { fail(e); if (!account.signedIn()) show("out"); });
