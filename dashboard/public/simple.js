import { showGuard, placeGuard } from "./guard.js";
// The simple screen: check, fix, check again. All text is added with textContent.
import { EXPLAIN } from "./explain.js";
import { PRIVACY, TERMS, UPDATED } from "./legal.js";
import { verdict } from "./verdict.js";
import { AREAS, YOURS, state as itemState, prompt as askAll, guide, master, autoFixable } from "./checklist.js";
import { ITEMS, state, prompt as askFor } from "./hardening.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(Boolean));
  return n;
};
$("count").parentElement.prepend(el("p", { id: "question", className: "where", textContent: "Safe to launch?", hidden: true }));
const LEVEL = { CRITICAL: "Urgent", HIGH: "Important", MEDIUM: "Improve", LOW: "Check" };
let target = null; // { mode, repo }
let assistant = "cursor";
let found = [];
const TIPS = {
  CRITICAL: "Fix this now. Someone could break in or steal data.",
  HIGH: "Fix this soon. It makes an attack much easier.",
  MEDIUM: "Makes your app safer. Fix it when you can.",
  LOW: "Not confirmed. Look at it when you have time.",
};
const AREA_NAMES = {
  auth: "Signing in", authz: "Who can see what", database: "Database rules", api: "Requests to your server", secrets: "Passwords and keys",
  session: "Staying signed in", injection: "Harmful input", browser: "Browser protection", abuse: "Too many requests", data: "Private data",
  upload: "File uploads", dependencies: "Outside packages", server: "Server settings", logging: "Error records and backups", ai: "AI features",
};
const AREA_STATE = {
  PASS: ["Looks good", "Automatic checks found nothing here. That is not a guarantee."],
  FAIL: ["Problem found", "See the problems listed above."],
  "NEEDS REVIEW": ["Have a look", "Something here can be improved."],
  "NOT VERIFIED": ["Could not check", "This needs a test by a person on the running app."],
};
const hint = (text) => { const n = el("span", { className: "tip", tabIndex: 0, textContent: "?", ariaLabel: text }); n.dataset.tip = text; return n; };

function view(name) {
  for (const v of document.querySelectorAll(".view")) v.hidden = v.id !== `view-${name}`;
  for (const b of document.querySelectorAll("nav button")) b.toggleAttribute("aria-current", b.dataset.view === name);
  fail("");
  placeGuard(name);
}
for (const b of document.querySelectorAll("[data-view]")) b.addEventListener("click", () => view(b.dataset.view));

function show(id) {
  for (const s of ["start", "working", "results"]) $(s).hidden = s !== id;
  if (id === "results" && activity.childElementCount) { activityBox.open = false; $("results").append(activityBox); }
  if (id === "working") $("guard").hidden = true;
  else if (id === "start" && $("repo").value) showGuard($("repo").value);
  else if (id === "results") showGuard(target?.mode === "repo" ? target.repo : "");
}
function fail(message) {
  $("error").textContent = message; $("error").hidden = !message;
  if (message) $("error").scrollIntoView({ block: "nearest" });
}
let toastTimer;
function toast(text) {
  $("toast").textContent = text; $("toast").hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => ($("toast").hidden = true), 2500);
}
async function call(path, body, signal) {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-vibeguard": "1" }, body: JSON.stringify(body), signal });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Something went wrong.");
  return res;
}
// ---------- the waiting screen ----------
const STAGES = { 1: [10, "Testing the app before changing it"], 2: [35, "Writing the fixes"], 3: [75, "Testing the fixes"], 4: [88, "Adding the final safety files"], 5: [95, "Saving the changes"] };
function progress(percent, text) {
  const value = Math.max(percent, Number($("work-bar").value));
  $("work-bar").value = value; $("percent").textContent = `${value}%`;
  if (text) $("working-step").textContent = text;
}
function startProgress(title, text) {
  $("working-title").textContent = title;
  $("done-tick").setAttribute("hidden", ""); $("percent").hidden = false;
  $("work-bar").value = 0; progress(2, text);
}
async function finishProgress() {
  progress(100, "Done");
  $("percent").hidden = true; $("done-tick").removeAttribute("hidden");
  await new Promise((r) => setTimeout(r, 1200));
}
// which AI is doing the work right now, in small letters under the step
const aiNow = el("p", { className: "where", role: "status" });
$("working-step").after(aiNow);
// every step as it happens; it stays with the results afterwards
const activity = el("ul", { style: "list-style:none;padding:0;margin:8px 0;max-height:260px;overflow:auto;text-align:left;font-size:13px;line-height:1.7" });
const activityBox = el("details", { open: true, style: "width:100%;margin-top:12px" });
activityBox.append(el("summary", { textContent: "What VibeGuard is doing" }), activity);
aiNow.after(activityBox);
function record(text) {
  const last = activity.lastElementChild;
  if (last?.dataset.text === text) return;
  if (last) last.textContent = `\u2713 ${last.dataset.text}`;
  const item = el("li", { textContent: `\u2022 ${text}` });
  item.dataset.text = text;
  activity.append(item);
  while (activity.childElementCount > 200) activity.firstElementChild.remove();
  activity.scrollTop = activity.scrollHeight;
}
function fromEngine(line) {
  if (line.startsWith("AI_NOW ")) { aiNow.textContent = `AI: ${line.slice(7)}`; return record(`Asking ${line.slice(7)}`); }
  if (line.startsWith("STEP ")) return record(line.slice(5));
  const step = line.match(/^PROGRESS (\d+)\|(.+)/) || null;
  if (step) { record(step[2]); return progress(Number(step[1]), step[2]); }
  const stage = line.match(/^\[([1-5])\/5\]/);
  if (stage) progress(...STAGES[stage[1]]);
}

async function job(path, body, on, signal) {
  aiNow.textContent = "";
  activity.replaceChildren();
  $("working-step").parentElement.append(activityBox);
  activityBox.open = true;
  const reader = (await call(path, body, signal)).body.getReader();
  const dec = new TextDecoder();
  let buf = "", error = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) > -1) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      if (!chunk.startsWith("data: ")) continue;
      const ev = JSON.parse(chunk.slice(6));
      if (ev.type === "log") fromEngine(ev.line);
      if (ev.type === "gate") progress(ev.status === "ok" ? 15 : 5, ev.text);
      if (ev.type === "error") error = ev.message; else on(ev);
    }
  }
  if (error) throw new Error(error);
}
function countTo(n) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return ($("count").textContent = n);
  const start = performance.now();
  const step = (t) => { const p = Math.min(1, (t - start) / 700); $("count").textContent = Math.round(n * p); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function headline(n, text, detail) {
  $("tick").toggleAttribute("hidden", n !== 0);
  $("count").hidden = n === 0;
  countTo(n);
  $("verdict").textContent = text;
  $("detail").textContent = detail;
}

async function copyPrompt(finding) {
  try {
    const { prompt } = await (await call("/api/fixmate", { action: "prompt", id: finding.id, assistant })).json();
    await navigator.clipboard.writeText(prompt);
    await call("/api/fixmate", { action: "mark", id: finding.id });
    toast("Copied. Paste it into your AI tool, then press Check again.");
  } catch (e) { fail(e.message); }
}

async function renderList(findings) {
  const { assistants, marks } = await (await call("/api/fixmate", { action: "status" })).json();
  const select = el("select", { ariaLabel: "Your AI tool", onchange: (e) => (assistant = e.target.value) }, ...assistants.map((a) => el("option", { value: a.id, textContent: a.label })));
  select.value = assistant;
  const fixed = marks.filter((m) => m.status === "resolved").length;
  const items = findings.map((f) => {
    const info = EXPLAIN[f.rule];
    const mark = marks.find((m) => m.key === `${f.rule}|${f.file}|${f.title}`);
    return el("details", { className: "item" },
      el("summary", {}, el("span", { className: `tag ${f.severity}`, textContent: LEVEL[f.severity] }), info ? info.what : f.title, hint(TIPS[f.severity] || "")),
      info && el("p", { textContent: info.risk }),
      el("p", { className: "where", textContent: `${f.title} (${f.file}, line ${f.line})` }),
      mark?.status === "unresolved" && el("p", { textContent: "Your last change did not fix this. Copy the prompt again." }),
      el("button", { className: "small", type: "button", textContent: "Copy fix prompt", onclick: () => copyPrompt(f) }));
  });
  const isSerious = (f) => f.severity === "CRITICAL" || f.severity === "HIGH";
  const smaller = items.filter((_, i) => !isSerious(findings[i]));
  $("list").replaceChildren(...[
    fixed ? el("p", { textContent: `${fixed} ${fixed === 1 ? "problem you fixed is" : "problems you fixed are"} confirmed.` }) : null,
    findings.length ? el("div", { className: "tools" }, el("span", { textContent: "My AI tool:" }), select) : null,
    ...items.filter((_, i) => isSerious(findings[i])),
    smaller.length ? el("details", { className: "smaller" }, el("summary", { textContent: `Smaller things (${smaller.length})` }), ...smaller) : null,
  ].filter(Boolean));
}

// ---------- extra protection ----------
const extra = el("details", { className: "item", hidden: true });
$("checked").before(extra);
function showExtra(findings) {
  extra.replaceChildren(
    el("summary", { textContent: `Extra protection (${ITEMS.length})` }),
    el("p", { className: "where", textContent: "Copy a prompt into your AI tool. Not every app needs all of these." }),
    ...ITEMS.map((item) => {
      const s = state(item, findings);
      return el("div", { className: "extra" }, el("span", { textContent: item.name }), el("span", { className: `where ${s.key}`, textContent: s.label }),
        el("button", { className: "small", type: "button", textContent: "Copy prompt", onclick: async () => {
          try { await navigator.clipboard.writeText(askFor(item)); toast("Copied. Paste it into your AI tool."); } catch (e) { fail(e.message); }
        } }));
    }));
  extra.hidden = false;
}

// ---------- the full launch checklist ----------
const masterButton = el("button", { className: "big", type: "button", textContent: "Copy master prompt (fixes everything, step by step)", hidden: true,
  onclick: () => copy(master(found)) });
$("fix").after(masterButton);
const fixNote = el("p", { className: "muted" });
$("fix").before(fixNote);
const full = el("details", { className: "item", hidden: true });
$("checked").before(full);
const copy = async (text) => {
  try { await navigator.clipboard.writeText(text); toast("Copied. Paste it into your AI tool."); } catch (e) { fail(e.message); }
};
const small = (textContent, onclick) => el("button", { className: "small", type: "button", textContent, onclick });
// ticks are a convenience kept in this app only, separately for each project
const ticks = (project) => { try { return new Set(JSON.parse(localStorage.getItem(`ticks:${project}`)) || []); } catch { return new Set(); } };
function showList(findings, project) {
  const done = ticks(project);
  const areas = AREAS.map(([area, items]) => {
    const states = items.map((i) => itemState(i, findings));
    const open = items.filter((_, k) => states[k].key !== "clear");
    const found = states.filter((s) => s.key === "found").length;
    return el("details", { className: "area" },
      el("summary", { textContent: `${area} (${items.length})${found ? ` · ${found} with problems` : ""}` }),
      open.length ? small("Copy prompt for this group", () => copy(askAll(open))) : null,
      ...items.map((i, k) => el("div", { className: "extra" }, el("span", { textContent: i.name }), el("span", { className: `where ${states[k].key}`, textContent: states[k].label }), small("Copy prompt", () => copy(askAll([i]))))));
  });
  const yours = el("details", { className: "area" }, el("summary", { textContent: `Only you can check (${YOURS.length})` }),
    ...YOURS.map((y) => el("div", { className: "extra two" }, el("label", { className: "mine" }, el("input", { type: "checkbox", checked: done.has(y.id), onchange: (e) => {
      const set = ticks(project);
      set[e.target.checked ? "add" : "delete"](y.id);
      try { localStorage.setItem(`ticks:${project}`, JSON.stringify([...set])); } catch { /* the tick is then not remembered */ }
    } }), y.name), small("Guide me", () => copy(guide(y))))));
  const all = AREAS.flatMap(([, items]) => items);
  const unchecked = all.filter((i) => !i.rules).length;
  full.replaceChildren(el("summary", { textContent: `Launch checklist (${all.length + YOURS.length})` }),
    el("p", { className: "where", textContent: `${all.length - unchecked} items have an automatic check, which can miss things. ${unchecked} are not checked, so use the prompt. ${YOURS.length} only you can answer.` }),
    ...areas, yours);
  full.hidden = false;
}

async function check(next) {
  target = next;
  fail(""); show("working");
  $("rest").hidden = true; $("rest-box").hidden = true;
  startProgress("Checking your app", "Getting started");
  let report = null;
  try {
    await job("/api/audit", { ...target, appDir: "." }, (ev) => {
      if (ev.type === "report") report = ev.report;
    });
    const n = report.summary.total;
    await finishProgress();
    const answer = verdict(report.summary, report.areas);
    $("question").hidden = false;
    headline(answer.serious, answer.title, answer.detail);
    $("areas").replaceChildren(...report.areas.map((a) => {
      const [label, why] = AREA_STATE[a.status];
      return el("div", { className: `status ${a.status.split(" ")[0]}` }, el("span", { textContent: AREA_NAMES[a.id] || a.name }), el("span", {}, el("b", { textContent: label }), hint([why, a.note, a.manual].filter(Boolean).join(" "))));
    }));
    $("checked").hidden = !report.areas.length;
    $("fix").hidden = !n; $("fix").disabled = false;
    showWatch().catch((e) => fail(e.message));
    undoButton.hidden = !report.canUndo;
    found = report.findings;
    const { id, gone, fresh } = report.scan;
    if (gone !== null) $("detail").textContent += ` Since your last check: ${gone} no longer found, ${fresh} new.`;
    $("report").href = `/api/report/${id}`; $("report").hidden = false;
    loadHistory();
    await renderList(found);
    masterButton.hidden = false;
    const can = autoFixable(found).length;
    fixNote.textContent = found.length ? `"Fix my app" can try ${can} of ${found.length}. ${found.length - can ? `The other ${found.length - can} need the master prompt.` : "Test your app after it."}` : "";
    showExtra(found);
    showList(found, report.scan.id && (target.folder || target.repo || "sample"));
    show("results");
  } catch (e) { show("start"); fail(e.message); }
}

function showFixed(fixed, total) {
  masterButton.hidden = true;
  moreUsage.hidden = true;
  fixNote.textContent = "";
  $("question").hidden = true;
  $("tick").toggleAttribute("hidden", fixed !== total);
  $("count").hidden = false; $("count").textContent = `${fixed}/${total}`;
  $("verdict").textContent = "problems fixed";
}
async function fillAssistants() {
  const { assistants } = await (await call("/api/fixmate", { action: "status" })).json();
  $("rest-ai").replaceChildren(...assistants.map((a) => el("option", { value: a.id, textContent: a.label })));
  $("rest-ai").value = assistant;
}
$("rest-ai").addEventListener("change", (e) => (assistant = e.target.value));
function showRest(left) {
  $("rest").hidden = !left;
  $("rest-box").hidden = !left;
  if (left) fillAssistants().catch((e) => fail(e.message));
  $("rest").textContent = `Copy prompt for the other ${left}`;
}
$("rest").addEventListener("click", async () => {
  try {
    const { prompt } = await (await call("/api/left-prompt", { assistant })).json();
    await navigator.clipboard.writeText(prompt);
    toast("Copied. Paste it into your AI tool, then press Check again.");
  } catch (e) { fail(e.message); }
});

// Shown only when a free limit ran out. It opens the key boxes in AI setup.
const moreUsage = el("button", { className: "big", type: "button", textContent: "Improve usage", hidden: true, onclick: () => {
  [...document.querySelectorAll("nav button, nav a")].find((b) => b.textContent.trim() === "AI setup")?.click();
  const card = $("save-keys").closest("details");
  card.open = true;
  card.scrollIntoView({ behavior: "smooth" });
} });
$("fix").before(moreUsage);
// The page still has an NVIDIA box, which is no longer used: the same box now takes a Groq key.
const groq = $("k1");
if (groq.dataset.key === "NVIDIA_API_KEY") {
  groq.dataset.key = "GROQ_API_KEY";
  const label = document.querySelector('label[for="k1"]');
  label.replaceChildren("Groq ", el("a", { href: "https://console.groq.com/keys", target: "_blank", rel: "noopener", textContent: "Get a key" }));
  $("keys-note").nextElementSibling.textContent = "Your code is sent to the service whose key is used. Free plans may keep it or learn from it.";
}
// ---------- which projects Always protect is on ----------
const protectedRows = el("div");
const protectedCard = el("div", { className: "card" }, el("h2", { textContent: "Protected projects" }), protectedRows,
  el("p", { className: "where", textContent: "Each protected project uses your AI limit when its code changes. The more projects you protect, the faster the limit runs out." }));
$("view-protect").append(protectedCard);
let listing = 0;
async function showProtected() {
  const mine = ++listing;
  protectedRows.replaceChildren(el("p", { textContent: "Checking your projects..." }));
  try {
    const res = await fetch("/api/protected");
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    if (mine !== listing) return; // a newer check is running
    protectedRows.replaceChildren(
      ...(data.on.length ? data.on.map((r) => el("p", {}, el("b", { textContent: "\u2705 " }), r)) : [el("p", { textContent: "No project is protected yet." })]),
      ...(data.unknown ? [el("p", { className: "where", textContent: `${data.unknown} ${data.unknown === 1 ? "project" : "projects"} could not be checked.` })] : []));
  } catch (e) { if (mine === listing) protectedRows.replaceChildren(el("p", { textContent: e.message })); }
}
document.querySelector('nav button[data-view="protect"]')?.addEventListener("click", showProtected);
// the message under the buttons changes after Activate or Turn off
new MutationObserver(() => { if (/^(Activated|Turned off)/.test($("protect-note").textContent)) showProtected(); })
  .observe($("protect-note"), { childList: true });

// this button reads your projects; signing in to VibeGuard itself is separate
$("login").textContent = "Connect GitHub";
$("logout").textContent = "Disconnect";
// ---------- VibeGuard account ----------
// Signing up (Google or GitHub, then a username) comes first. The gate covers the app until then.
const gate = el("div", { id: "gate" });
gate.style.cssText = "position:fixed;inset:0;z-index:50;background:#08231c;display:none;place-items:center;padding:24px;overflow:auto";
const gateBox = el("div", { className: "card" });
gateBox.style.cssText = "width:min(440px,100%);text-align:center";
gate.append(gateBox);
document.body.append(gate);
const greeting = el("div", { className: "card" });
$("view-home").prepend(greeting);
// Privacy policy and terms, readable before signing up and from Settings.
function legal(title, sections) {
  const box = el("dialog", { className: "card", style: "max-width:640px;max-height:80vh;overflow:auto;text-align:left;color:#f2faf7" },
    el("h2", { textContent: title }), el("p", { className: "where", textContent: `Last updated: ${UPDATED}` }),
    ...sections.flatMap(([head, text]) => [el("h3", { textContent: head }), el("p", { textContent: text })]),
    el("button", { type: "button", className: "small", textContent: "Close", onclick: () => box.close() }));
  box.addEventListener("close", () => box.remove());
  // inside the gate when it is up, because everything behind it is switched off
  (gate.style.display === "none" ? document.body : gate).append(box);
  box.showModal();
  box.scrollTop = 0; // focusing Close would open it at the bottom
}
const legalLinks = () => el("p", { className: "where" },
  el("button", { type: "button", className: "small", textContent: "Privacy Policy", onclick: () => legal("Privacy Policy", PRIVACY) }), " ",
  el("button", { type: "button", className: "small", textContent: "Terms of Use", onclick: () => legal("Terms of Use", TERMS) }));

// Settings has its own tab. Everything about the account lives there.
const settings = el("div");
const settingsView = el("div", { id: "view-settings", className: "view", hidden: true }, el("h1", { textContent: "Settings" }), settings);
$("view-help").before(settingsView);
const settingsTab = el("button", { type: "button", textContent: "Settings", onclick: () => { view("settings"); fetch("/api/account").then((r) => r.json()).then(showAccount).catch(() => {}); } });
settingsTab.dataset.view = "settings";
document.querySelector('nav button[data-view="help"]').before(settingsTab);
function lock(on) {
  gate.style.display = on ? "grid" : "none";
  for (const node of document.body.children) if (node !== gate) node.inert = on; // keyboard cannot reach behind it
}
let waiting = null;
async function accountCall(path_, body) {
  // not call(): the suggested usernames come with the error
  const res = await fetch(path_, { method: "POST", headers: { "content-type": "application/json", "x-vibeguard": "1" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong."), { suggestions: data.suggestions });
  return data;
}
/** A username box with free suggestions when the name is taken. */
function usernameForm(label, note) {
  const input = el("input", { type: "text", maxLength: 20, placeholder: "letters, numbers or _", autocomplete: "off" });
  input.setAttribute("aria-label", "Username");
  const ideas = el("div");
  const state = el("p", { role: "status" });
  const say = (text, color) => { state.textContent = text; state.style.color = color || ""; };
  let timer, asked = 0;
  const button = el("button", { className: "big", type: "button", textContent: label, disabled: true, onclick: () => save() });
  // yellow while checking, green when free; the button works only on green
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const mine = ++asked, name = input.value.trim();
    button.disabled = true; note.textContent = ""; ideas.replaceChildren();
    if (!name) return say("");
    say("Checking...", "#ffd166");
    timer = setTimeout(async () => {
      try {
        const answer = await accountCall("/api/account/check", { username: name });
        if (mine !== asked) return; // the person kept typing
        say(answer.free ? `\u2713 ${name.toLowerCase()} is available` : answer.reason, answer.free ? "#34e29b" : "#ff8f8f");
        button.disabled = !answer.free;
        ideas.replaceChildren(...(answer.suggestions || []).map((idea) => el("button", { className: "small", type: "button", textContent: idea, onclick: () => { input.value = idea; input.dispatchEvent(new Event("input")); } })));
      } catch (e) { if (mine === asked) say(e.message, "#ff8f8f"); }
    }, 500);
  });
  async function save() {
    note.textContent = ""; ideas.replaceChildren();
    try { showAccount(await accountCall("/api/account/username", { username: input.value })); }
    catch (e) {
      if (e.suggestions?.length) say(`${e.message} Try one of these:`, "#ff8f8f");
      else note.textContent = e.message;
      ideas.replaceChildren(...(e.suggestions || []).map((name) => el("button", { className: "small", type: "button", textContent: name, onclick: () => { input.value = name; input.dispatchEvent(new Event("input")); } })));
    }
  }
  return [input, state, button, ideas];
}
/** Disconnect GitHub, or swap to another one. Small on purpose: few people need it. */
function githubCard() {
  const box = el("div", { className: "card" }, el("h2", { textContent: "GitHub" }));
  const note = el("p", { className: "where", role: "alert" });
  const disconnect = async (another) => {
    const ask = another ? "GitHub connects the account your browser is signed in to. VibeGuard will disconnect and open GitHub so you can sign out there, then press Connect GitHub." : "Disconnect GitHub from your VibeGuard account on all devices?";
    if (!confirm(ask)) return;
    note.textContent = "";
    try {
      await accountCall("/api/github/logout", {});
      if (another) window.open("https://github.com/logout", "_blank", "noopener");
      location.reload();
    } catch (e) { note.textContent = e.message; }
  };
  fetch("/api/github").then((r) => r.json()).then(({ user }) => {
    box.append(el("p", { textContent: user ? `Connected: ${user}` : "Not connected. Connect it on the Scan and fix once page." }),
      ...(user ? [el("button", { className: "small", type: "button", textContent: "Disconnect GitHub", onclick: () => disconnect(false) }),
        el("button", { className: "small", type: "button", textContent: "Use another GitHub", onclick: () => disconnect(true) })] : []), note);
  }).catch(() => {});
  return box;
}
function usageCard() {
  const line = el("p", { textContent: "Checking..." });
  // the server counts a day from midnight UTC
  const reset = new Date(); reset.setUTCHours(24, 0, 0, 0);
  fetch("/api/account/usage").then(async (r) => { if (!r.ok) throw new Error(); return r.json(); })
    .then(({ used, limit }) => (line.textContent = `${used} of ${limit} free AI requests used today. Resets at ${reset.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}.`))
    .catch(() => (line.textContent = "Your usage could not be loaded right now."));
  return el("div", { className: "card" }, el("h2", { textContent: "Free AI limit" }), line, el("p", { className: "where", textContent: "If you add your own key, it is used first and does not count here." }));
}
function accountSettings(me) {
  const note = el("p", { className: "where", role: "alert" });
  // the desktop app has no pop-up text box, so the name is typed right here
  const typed = el("input", { type: "text", placeholder: `Type delete/${me.username} to confirm`, autocomplete: "off" });
  typed.setAttribute("aria-label", "Type delete/ and your username to delete the account");
  const confirmBox = el("div", { hidden: true }, el("p", { textContent: "This cannot be undone. Your account, username, saved keys and past checks are removed. Projects with Always protect stay on until you turn them off." }), typed,
    el("p", {}, el("b", { textContent: `Type delete/${me.username}` })), el("button", { className: "small", type: "button", textContent: "Yes, delete forever", onclick: async () => {
      if (typed.value !== `delete/${me.username}`) return (note.textContent = `Nothing was deleted. Type exactly delete/${me.username} in small letters.`);
      try { await accountCall("/api/account/delete", {}); location.reload(); } catch (e) { note.textContent = e.message; }
    } }));
  const remove = el("button", { className: "small", type: "button", textContent: "Delete my account permanently", onclick: () => { confirmBox.hidden = false; typed.focus(); } });
  remove.style.color = "#ff8f8f";
  return [
    el("div", { className: "card" }, el("h2", { textContent: "Account" }), el("p", { textContent: me.email }), el("p", { textContent: "Change username" }), ...(me.changeAfter
      ? [el("p", { className: "where", textContent: `You can change it again on ${new Date(me.changeAfter).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}.` })]
      : usernameForm("Save new username", note))),
    usageCard(),
    githubCard(),
    el("div", { className: "card" }, el("h2", { textContent: "Delete account" }), remove, confirmBox, note),
  ];
}
function showAccount(me) {
  clearInterval(waiting);
  // another account: start the screen again so nothing of the last one stays on it
  if (me.switched) return location.reload();
  const button = (text, onclick, className = "big") => el("button", { className, type: "button", textContent: text, onclick });
  const note = el("p", { className: "where", role: "alert" });
  const run = async (job) => { note.textContent = ""; try { await job(); } catch (e) { note.textContent = e.message; } };
  const signOut = () => button("Sign out of VibeGuard", () => run(async () => showAccount(await accountCall("/api/account/logout", {}))), "link");
  if (!me.signedIn) {
    const signIn = (provider) => () => run(async () => {
      const { url } = await accountCall("/api/account/login", { provider });
      window.open(url, "_blank", "noopener");
      note.textContent = "Finish signing in in your browser.";
      clearInterval(waiting);
      let tries = 0;
      waiting = setInterval(async () => {
        const now = await (await fetch("/api/account")).json().catch(() => ({}));
        if (now.signedIn) showAccount(now);
        else if (++tries > 90) { clearInterval(waiting); note.textContent = "Sign-in took too long. Press the button again."; }
      }, 2000);
    });
    gateBox.replaceChildren(el("h1", { textContent: "Welcome to VibeGuard" }), el("p", { textContent: "Sign up or sign in. One account works on every device." }),
      button("Continue with Google", signIn("google")), button("Continue with GitHub", signIn("github")), note,
      el("p", { className: "where", textContent: "By continuing you confirm you are 18 or older and agree to the Terms and Privacy Policy." }), legalLinks());
    lock(true);
  } else if (!me.username && !me.offline) {
    gateBox.replaceChildren(el("h1", { textContent: "Choose your username" }), ...usernameForm("Continue", note), el("p", { className: "where", textContent: "You can change it later, once every 14 days." }), note, signOut());
    lock(true);
  } else {
    greeting.replaceChildren(el("h2", { textContent: `Hi, ${me.username || me.email}!` }),
      ...(me.offline ? [el("p", { className: "where", textContent: "The account server could not be reached." })] : []));
    settings.replaceChildren(legalLinks(), ...(me.offline ? [el("p", { textContent: "The account server could not be reached." })] : accountSettings(me)),
      el("div", { className: "card" }, signOut(), note));
    lock(false);
  }
}
fetch("/api/account").then((r) => r.json()).then(showAccount).catch(() => {});

async function fixFolderNow() {
  const ai = $("agent").value === "ollama" ? "The AI runs on your computer, so your code stays here." : "Code files are sent to an online AI. Files with secret keys are not sent.";
  if (!confirm(`VibeGuard will change files in your folder. A backup is saved first, so you can undo. ${ai} Continue?`)) return;
  fail(""); show("working");
  startProgress("Fixing your app", "Getting started. Do not edit your files until this finishes.");
  let result = null;
  try {
    await job("/api/patch", { ...target, appDir: ".", agent: $("agent").value, model: chosen }, (ev) => {
      if (ev.type === "folder-result") result = ev;
    });
    if (!result) throw new Error("The fix did not finish. Please try again.");
    await finishProgress();
    await check(target); // show what is true now
    const n = result.changed.length;
    $("detail").textContent += n
      ? ` Changed ${n} ${n === 1 ? "file" : "files"}: ${result.changed.join(", ")}. Run your app and test it.`
      : ` No file was changed. ${result.notes[0] || ""}`;
    moreUsage.hidden = !result.limit;
    if (result.limit) $("detail").textContent += " Your free AI limit ran out. Fixed files are saved. Add your own free key, then press Fix my app to continue.";
  } catch (e) { show("results"); fail(e.message); }
}
async function undoNow() {
  if (!confirm("Put the files back the way they were before the last fix?")) return;
  fail("");
  let result = null;
  try {
    await job("/api/undo-folder", target, (ev) => { if (ev.type === "undone") result = ev; });
    await check(target);
    toast(`${result.restored.length} ${result.restored.length === 1 ? "file" : "files"} put back.`);
    if (result.kept.length) fail(`Not undone, because you edited them after the fix: ${result.kept.join(", ")}`);
  } catch (e) { fail(e.message); }
}
const undoButton = el("button", { className: "small", type: "button", textContent: "Undo last fix", hidden: true, onclick: undoNow });
$("again").before(undoButton);

// ---------- Live Guard (desktop app only) ----------
const watchButton = el("button", { className: "small", type: "button", hidden: true, onclick: async () => {
  try {
    const now = await window.vibeguard.guardState();
    const next = await window.vibeguard.setGuard(now === target.folder ? "" : target.folder);
    toast(next ? "Live Guard is on. You can close this window." : "Live Guard is off.");
    await showWatch();
  } catch (e) { fail(e.message); }
} });
$("again").before(watchButton);
async function showWatch() {
  watchButton.hidden = !(window.vibeguard?.setGuard && target?.mode === "folder");
  if (!watchButton.hidden) watchButton.textContent = (await window.vibeguard.guardState()) === target.folder ? "Stop Live Guard" : "Turn on Live Guard";
}
window.vibeguard?.onOpenFolder?.((folder) => check({ mode: "folder", folder }));

async function fix() {
  if (target.mode === "folder") return fixFolderNow();
  undoButton.hidden = true;
  const repo = target.mode === "repo";
  if (repo && !confirm("VibeGuard will open a pull request on your GitHub project. Your code does not change until you accept it. Continue?")) return;
  fail(""); show("working");
  startProgress("Fixing your app", "Getting started. Keep this window open.");
  let patch = null, pr = "", passed = null, result = null;
  try {
    await job("/api/patch", { ...target, appDir: ".", openPr: repo, agent: $("agent").value, model: chosen }, (ev) => {
      if (ev.type === "patch-report") patch = ev.report;
      if (ev.type === "gate-result") passed = ev.passed;
      if (ev.type === "pr") pr = ev.url;
      if (ev.type === "fix-result") result = ev;
    });
    if (repo ? result : passed !== false && patch) await finishProgress();
    if (repo) {
      if (!result) throw new Error("The fix did not finish. Please try again.");
      $("fix").hidden = true;
      const left = result.left.length;
      showFixed(result.fixed, result.fixed + left);
      $("detail").textContent = pr ? "Check the fix below, accept it, then test your app." : "No code was changed automatically. Use the prompt below.";
      showRest(left);
      $("list").replaceChildren(...result.left.map((f) => el("div", { className: "item" },
        el("p", { textContent: EXPLAIN[f.rule]?.what || f.title }),
        el("p", { className: "where", textContent: `${f.title} (${f.file}, line ${f.line})` }))));
    } else {
      if (!patch || passed === false) throw new Error("The fix did not pass its safety tests, so it was not accepted.");
      const left = patch.summary.after.total;
      $("fix").hidden = true;
      showFixed(patch.summary.before.total - left, patch.summary.before.total);
      $("detail").textContent = "Fixed in a safe copy of the sample app.";
      showRest(left);
      // show only what is left; the sample app itself is not changed
      const still = new Set(patch.remaining);
      await renderList(found.filter((f) => still.has(`${f.rule}|${f.file}|${f.title}`)));
    }
    show("results");
  } catch (e) { show("results"); fail(e.message); }
}

$("check").addEventListener("click", () => {
  const repo = $("repo").value.trim();
  if (!repo) return fail("Choose a project first, or try the sample app.");
  check({ mode: "repo", repo });
});
// Only the desktop app can open a folder window, so a normal browser never shows this button.
if (window.vibeguard?.pickFolder) {
  const add = el("button", { className: "big", type: "button", textContent: "Add a folder from this computer", onclick: async () => {
    const folder = await window.vibeguard.pickFolder();
    if (folder) check({ mode: "folder", folder });
  } });
  $("sample").before(add, el("p", { className: "where", textContent: "No GitHub needed. Checking does not change your files." }));
}
$("sample").addEventListener("click", () => check({ mode: "demo" }));
$("again").addEventListener("click", () => check(target));
$("fix").addEventListener("click", fix);
// ---------- local AI setup ----------
let pulling = null; // { button, abort } while a download runs
let local = null, chosen = ""; // last status from the server, and the model the person picked
const downloaded = () => local.downloaded || [];
const sizeOf = (name) => local.models.find((m) => m.name === name)?.sizeGb;

async function localSetup() {
  const on = $("agent").value === "ollama";
  $("local").hidden = !on;
  if (!on) return ($("agent-note").textContent = "");
  $("agent-note").textContent = "Looking at your computer...";
  local = await (await fetch("/api/local-ai")).json();
  const { specs, suggestion, models } = local;
  const best = suggestion.model?.name;
  $("local-pc").textContent = [`${specs.cpu} (${specs.cores} threads)`, specs.gpu ? `${specs.gpu.name}${specs.gpu.vramGb ? ` ${specs.gpu.vramGb} GB` : ""}` : "No graphics card found", `${specs.ramGb} GB memory`, specs.diskGb === null ? null : `${specs.diskGb} GB free disk`].filter(Boolean).join(" · ");
  $("local-pick").textContent = best ? `Recommended for your computer: ${best}. ${suggestion.reason}` : suggestion.reason;
  const names = [...new Set([...models.map((m) => m.name), ...downloaded()])];
  if (!names.includes(chosen)) chosen = best || downloaded()[0] || names[0];
  $("local-model").replaceChildren(...names.map((n) => el("option", { value: n, textContent: [n, sizeOf(n) && `${sizeOf(n)} GB`, n === best && "recommended", downloaded().includes(n) && "downloaded"].filter(Boolean).join(" · ") })));
  $("local-model").value = chosen;
  showChoice();
}

function showChoice() {
  const { ok, running, suggestion, models, specs, canInstall, installed } = local;
  const rank = (n) => models.findIndex((m) => m.name === n);
  const size = sizeOf(chosen), have = downloaded().includes(chosen), up = ok || running;
  const noSpace = !have && size && specs.diskGb !== null && specs.diskGb < size + 3;
  $("local-warn").textContent = noSpace ? "There is not enough free disk space for this model."
    : size && rank(chosen) > rank(suggestion.model?.name) ? "This model is bigger than recommended. It may be very slow or fail on this computer."
    : models.find((m) => m.name === chosen)?.note || "";
  $("agent-note").textContent = !up ? (canInstall && !installed ? "Ollama is not installed yet. Press Install Ollama." : local.message) : have ? `Ready. Using ${chosen} on your computer.`
    : ok ? `${chosen} is not downloaded yet. Until then VibeGuard uses ${local.model}.` : "No model is downloaded yet.";
  $("local-install").hidden = up || canInstall;
  $("local-setup").hidden = !(pulling?.button === "local-setup" || (!up && canInstall));
  if (!pulling) {
    $("local-setup").textContent = installed ? "Start Ollama" : "Install Ollama";
    $("local-download").textContent = size ? `Download ${size} GB` : "Download";
  }
  $("local-download").hidden = pulling?.button !== "local-download" && (!up || have || !size || noSpace);
}

function duration(seconds) {
  if (seconds < 60) return `${Math.ceil(seconds)} sec`;
  const mins = Math.ceil(seconds / 60);
  const days = Math.floor(mins / 1440), hours = Math.floor((mins % 1440) / 60), rest = mins % 60;
  if (days) return `${days} day${days > 1 ? "s" : ""} ${hours} hr`;
  return hours ? `${hours} hr ${rest} min` : `${rest} min`;
}

// Speed and time left, measured over the last few seconds.
let samples = [];
function speed({ completed, total }) {
  const now = Date.now();
  if (samples.length && completed < samples.at(-1)[1]) samples = [];
  samples.push([now, completed]);
  while (samples.length > 2 && now - samples[0][0] > 4000) samples.shift();
  const rate = (completed - samples[0][1]) / ((now - samples[0][0]) / 1000);
  const gb = (n) => (n / 1e9).toFixed(2);
  const parts = total ? [`${gb(completed)} of ${gb(total)} GB`] : [];
  if (rate > 0) {
    parts.push(rate >= 1e6 ? `${(rate / 1e6).toFixed(1)} MB/s` : `${Math.round(rate / 1e3)} KB/s`);
    const left = (total - completed) / rate;
    if (total && left > 0) parts.push(`${duration(left)} left`);
  }
  return parts.join(" · ");
}

function stopped() { // back to the normal buttons
  $("local-progress").hidden = true; $("local-status").textContent = "";
  $("local-cancel").hidden = true; $("local-model").disabled = false;
}

async function cancel() {
  if (!confirm("Cancel this download?")) return;
  const button = $("local-setup").hidden ? "local-download" : "local-setup";
  if (pulling) { pulling.cancelled = true; pulling.abort.abort(); }
  else await finishCancel(button);
}
async function finishCancel(button) {
  if (button === "local-setup") await call("/api/local-ai/cancel-install", {}).catch((e) => fail(e.message));
  stopped();
  toast("Download cancelled.");
  await localSetup();
}
$("local-cancel").addEventListener("click", cancel);
$("local-model").addEventListener("change", (e) => {
  chosen = e.target.value;
  stopped(); // a paused download of another model is left as it is
  showChoice();
});

// One button per task: start, then Pause, then Resume. The part already downloaded is kept.
async function transfer({ button, path, body, question, label, done }) {
  if (pulling) return pulling.button === button ? pulling.abort.abort() : toast("Another download is running.");
  const btn = $(button);
  const resuming = ["Resume download", "Try again"].includes(btn.textContent);
  if (question && !resuming && !confirm(question)) return;
  fail("");
  const abort = new AbortController();
  const task = (pulling = { button, abort });
  samples = [];
  $("local-cancel").hidden = false; $("local-cancel").disabled = false;
  $("local-model").disabled = true;
  btn.textContent = "Pause";
  $("local-progress").hidden = false; $("local-progress").value = 0;
  $("local-status").textContent = "Preparing...";
  try {
    await job(path, body, (ev) => {
      if (ev.type !== "progress") return;
      btn.disabled = ev.percent === null && ev.status !== "pulling manifest"; // no pause while installing
      $("local-cancel").disabled = btn.disabled;
      if (ev.percent !== null) $("local-progress").value = ev.percent;
      $("local-status").textContent = ev.percent === null ? `${ev.status}...` : [`${label}: ${ev.percent}%`, speed(ev)].filter(Boolean).join(" · ");
    }, abort.signal);
    pulling = null;
    btn.disabled = false;
    stopped();
    toast(done);
    await localSetup();
  } catch (e) {
    pulling = null;
    btn.disabled = false;
    if (task.cancelled) return finishCancel(button);
    $("local-model").disabled = false;
    btn.textContent = abort.signal.aborted ? "Resume download" : "Try again";
    $("local-status").textContent = abort.signal.aborted ? `Paused at ${$("local-progress").value}%. The downloaded part is saved.` : "It stopped.";
    if (!abort.signal.aborted) fail(e.message);
  }
}
const download = () => transfer({ button: "local-download", path: "/api/local-ai/pull", body: { model: chosen }, question: `Download ${chosen} (${sizeOf(chosen)} GB) to your computer?`, label: "Downloading", done: "Model downloaded." });
const setupOllama = () => transfer({ button: "local-setup", path: "/api/local-ai/install", body: {}, question: $("local-setup").textContent === "Start Ollama" ? "" : "Install Ollama on this computer? VibeGuard downloads it (about 2 GB) from Ollama's official GitHub page, checks the signature and installs it.", label: "Downloading Ollama", done: "Ollama is ready." });
$("local-setup").addEventListener("click", setupOllama);
$("agent").addEventListener("change", () => {
  $("ai-name").textContent = $("agent").value === "ollama" ? "AI on your computer (Ollama)" : "Online AI";
  localSetup();
});
$("home").addEventListener("click", () => { fail(""); show("start"); });
$("local-refresh").addEventListener("click", localSetup);
$("local-download").addEventListener("click", download);

// ---------- past checks ----------
async function loadHistory() {
  const { scans } = await (await fetch("/api/history")).json();
  $("no-history").hidden = !!scans.length;
  $("scans").replaceChildren(...scans.slice(0, 10).map((s) => el("div", { className: "item" },
    el("p", { textContent: `${s.project} · ${new Date(s.at).toLocaleString("en-IN")}` }),
    el("p", { className: "where", textContent: `${s.total} problems, ${s.urgent} urgent${s.gone === null ? "" : ` · ${s.gone} no longer found, ${s.fresh} new`}` }),
    s.elsewhere ? el("p", { className: "where", textContent: "Checked on another device" }) : el("a", { className: "small", href: `/api/report/${s.id}`, download: "", textContent: "Download report" }))));
}
loadHistory();
// new checks and other devices show up when the tab is opened
document.querySelector('[data-view="history"]')?.addEventListener("click", loadHistory);

// ---------- sign in with GitHub ----------
// The server does the waiting and remembers the sign-in; the page only shows it.
let login = null, watching = null, shownUser = null;
let askingToMove = false;
async function github() {
  const state = await (await fetch("/api/github")).json();
  const { user, pending, canSignIn } = state;
  login = pending;
  if (state.conflict && !askingToMove) {
    askingToMove = true;
    const yes = confirm(`The GitHub account ${state.conflict} is already connected to another VibeGuard account. Move it to this account? The other account will be disconnected from it.`);
    try { await call(yes ? "/api/github/move" : "/api/github/keep", {}); } catch (e) { fail(e.message); }
    askingToMove = false;
    return github();
  }
  $("signin").hidden = !!user; $("project").hidden = !user;
  $("login").hidden = !!pending; $("code").hidden = !pending;
  $("login").disabled = !canSignIn;
  if (pending) $("user-code").textContent = pending.userCode;
  clearTimeout(watching);
  if (pending) watching = setTimeout(() => github().catch(() => {}), 2000);
  if (state.error) fail(state.error);
  if (!user) { shownUser = null; return state; }
  if (user === shownUser) return state;
  shownUser = user;
  $("user").textContent = user;
  try {
    const { repos } = await (await call("/api/github/repos", {})).json();
    $("repo").replaceChildren(el("option", { value: "", textContent: repos.length ? "Select a project" : "No projects found" }), ...repos.map((r) => el("option", { value: r, textContent: r })));
  } catch (e) { shownUser = null; fail(e.message); }
  return state;
}
$("login").addEventListener("click", async () => {
  fail("");
  try { await call("/api/github/login", { stay: $("stay").checked }); await github(); } catch (e) { fail(e.message); }
});
$("check-login").addEventListener("click", async () => {
  fail("");
  try {
    await call("/api/github/check-now", {});
    const { user, error } = await github();
    toast(user ? "Signed in." : error || "GitHub has not confirmed it yet. Try again in a few seconds.");
  } catch (e) { fail(e.message); }
});
$("open-github").addEventListener("click", async () => {
  await navigator.clipboard.writeText(login.userCode).catch(() => {});
  window.open(login.url, "_blank", "noopener");
});
$("logout").addEventListener("click", async () => {
  if (!confirm("Sign out of GitHub in VibeGuard?")) return;
  await call("/api/github/logout", {}).catch((e) => fail(e.message));
  await github();
});
window.addEventListener("focus", () => github().catch(() => {})); // coming back from the browser
github().catch((e) => fail(e.message));
