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
async function call(path, body) {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-vibeguard": "1" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Something went wrong.");
  return res;
}
async function job(path, body, on) {
  const reader = (await call(path, body)).body.getReader();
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
    await job("/api/patch", { ...target, appDir: ".", openPr: repo }, (ev) => {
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
