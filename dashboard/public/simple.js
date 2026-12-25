// The simple screen: check, fix, check again. All text is added with textContent.
import { EXPLAIN } from "./explain.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(Boolean));
  return n;
};
const LEVEL = { CRITICAL: "Urgent", HIGH: "Important", MEDIUM: "Improve" };
let target = null; // { mode, repo }
let assistant = "cursor";
let found = [];

function show(id) { for (const s of ["start", "working", "results"]) $(s).hidden = s !== id; }
function fail(message) { $("error").textContent = message; $("error").hidden = !message; }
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
async function job(path, body, on, signal) {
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
      el("summary", {}, el("span", { className: `tag ${f.severity}`, textContent: LEVEL[f.severity] }), info ? info.what : f.title),
      info && el("p", { textContent: info.risk }),
      el("p", { className: "where", textContent: `${f.title} (${f.file}, line ${f.line})` }),
      mark?.status === "unresolved" && el("p", { textContent: "Your last change did not fix this. Copy the prompt again." }),
      el("button", { className: "small", type: "button", textContent: "Copy fix prompt", onclick: () => copyPrompt(f) }));
  });
  $("list").replaceChildren(...[
    fixed ? el("p", { textContent: `${fixed} ${fixed === 1 ? "problem you fixed is" : "problems you fixed are"} confirmed.` }) : null,
    findings.length ? el("div", { className: "tools" }, el("span", { textContent: "My AI tool:" }), select) : null,
    ...items,
  ].filter(Boolean));
}

async function check(next) {
  target = next;
  fail(""); show("working");
  $("working-title").textContent = "Checking your app";
  let report = null;
  try {
    await job("/api/audit", { ...target, appDir: "." }, (ev) => {
      if (ev.type === "gate") $("working-step").textContent = ev.text;
      if (ev.type === "report") report = ev.report;
    });
    const n = report.summary.total;
    const skipped = report.areas.filter((a) => a.status === "NOT VERIFIED").length;
    headline(n, n ? `problem${n === 1 ? "" : "s"} found` : "No problems found",
      `${report.summary.CRITICAL} urgent. ${skipped} of 15 areas could not be fully checked (see Advanced).`);
    $("fix").hidden = !n; $("fix").disabled = false; $("pr").hidden = true;
    found = report.findings;
    const { id, gone, fresh } = report.scan;
    if (gone !== null) $("detail").textContent += ` Since your last check: ${gone} no longer found, ${fresh} new.`;
    $("report").href = `/api/report/${id}`; $("report").hidden = false;
    loadHistory();
    await renderList(found);
    show("results");
  } catch (e) { show("start"); fail(e.message); }
}

async function fix() {
  const repo = target.mode === "repo";
  if (repo && !confirm("VibeGuard will open a pull request on your GitHub project. Your code does not change until you accept it. Continue?")) return;
  fail(""); show("working");
  $("working-title").textContent = "Fixing your app";
  $("working-step").textContent = "This can take a few minutes. Keep this window open.";
  let patch = null, pr = "", passed = null;
  try {
    await job("/api/patch", { ...target, appDir: ".", openPr: repo, agent: $("agent").value, model: chosen }, (ev) => {
      if (ev.type === "patch-report") patch = ev.report;
      if (ev.type === "gate-result") passed = ev.passed;
      if (ev.type === "pr") pr = ev.url;
    });
    $("fix").hidden = true;
    if (repo) {
      $("count").hidden = true; $("tick").toggleAttribute("hidden", !pr);
      $("verdict").textContent = pr ? "Your fix is ready" : "No automatic fix was made";
      $("detail").textContent = pr ? "Open it on GitHub, read the summary, then accept it." : "Use the fix prompts below.";
      if (pr) { $("pr").href = pr; $("pr").hidden = false; }
    } else {
      if (!patch || passed === false) throw new Error("The fix did not pass its safety tests, so it was not accepted.");
      const left = patch.summary.after.total;
      headline(left, left ? "problems still need you" : "All found problems are fixed",
        `${patch.summary.before.total - left} fixed in a safe copy of the sample app.`);
      // show only what is left; the sample app itself is not changed
      const still = new Set(patch.remaining);
      await renderList(found.filter((f) => still.has(`${f.rule}|${f.file}|${f.title}`)));
    }
    show("results");
  } catch (e) { show("results"); fail(e.message); }
}

$("check").addEventListener("click", () => {
  const repo = $("repo").value.trim();
  if (!repo) return fail("Type your project as username/project, or try the sample app.");
  check({ mode: "repo", repo });
});
$("repo").addEventListener("keydown", (e) => e.key === "Enter" && $("check").click());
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
$("agent").addEventListener("change", localSetup);
$("local-refresh").addEventListener("click", localSetup);
$("local-download").addEventListener("click", download);

// ---------- past checks ----------
async function loadHistory() {
  const { scans } = await (await fetch("/api/history")).json();
  $("history").hidden = !scans.length;
  $("scans").replaceChildren(...scans.slice(0, 10).map((s) => el("div", { className: "item" },
    el("p", { textContent: `${s.project} · ${new Date(s.at).toLocaleString("en-IN")}` }),
    el("p", { className: "where", textContent: `${s.total} problems, ${s.urgent} urgent${s.gone === null ? "" : ` · ${s.gone} no longer found, ${s.fresh} new`}` }),
    el("a", { className: "small", href: `/api/report/${s.id}`, download: "", textContent: "Download report" }))));
}
loadHistory();
