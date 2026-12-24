// VibeGuard dashboard UI. All dynamic content is built with textContent (never innerHTML).
import { EXPLAIN, GLOSSARY } from "./explain.js";
import { addTip } from "./tooltip.js";

const TERM_RE = new RegExp(`\\b(${Object.keys(GLOSSARY).join("|")})\\b`, "i");
/** Split a title so technical words get their own hover explanation. */
function withTerms(text) {
  return text.split(new RegExp(TERM_RE.source, "gi")).map((part) => {
    const word = Object.keys(GLOSSARY).find((w) => w.toLowerCase() === part.toLowerCase());
    if (!word) return part;
    const span = document.createElement("span");
    span.className = "term";
    span.textContent = part;
    addTip(span, [[part, GLOSSARY[word]]]);
    return span;
  });
}
const plainRows = (x) => [["What it is", x.what], ["Risk", x.risk], ["Fix", x.fix]];
const $ = (id) => document.getElementById(id);
const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "data") for (const [dk, dv] of Object.entries(v)) el.dataset[dk] = dv;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
};
const clear = (el) => el.replaceChildren();

const state = {
  demo: false, report: null, patch: null, patches: [], categories: [], config: {},
  filter: "ALL", busy: false, fixedKeys: null,
};
const SEV = ["CRITICAL", "HIGH", "MEDIUM"];
const key = (f) => `${f.rule}|${f.file}|${f.title}`;

// ---------- tabs ----------
const tabs = ["audit", "patch", "edge", "log"];
function showTab(name) {
  for (const t of tabs) {
    const sel = t === name;
    $(`t-${t}`).setAttribute("aria-selected", sel);
    $(`t-${t}`).tabIndex = sel ? 0 : -1;
    $(`p-${t}`).hidden = !sel;
  }
}
for (const t of tabs) {
  $(`t-${t}`).addEventListener("click", () => showTab(t));
  $(`t-${t}`).addEventListener("keydown", (e) => {
    const i = tabs.indexOf(t);
    const n = e.key === "ArrowRight" ? (i + 1) % 4 : e.key === "ArrowLeft" ? (i + 3) % 4 : null;
    if (n !== null) { showTab(tabs[n]); $(`t-${tabs[n]}`).focus(); }
  });
}

// ---------- status / log ----------
function setStatus(text, st) { const s = $("status"); s.textContent = text; s.dataset.state = st; }
function log(line) {
  const el = $("log");
  if (el.textContent === "Nothing yet.") el.textContent = "";
  el.textContent += line + "\n";
  el.scrollTop = el.scrollHeight;
}

// ---------- score ----------
function score(report) {
  if (!report) return null;
  const s = report.summary;
  const penalty = s.CRITICAL * 12 + s.HIGH * 6 + s.MEDIUM * 2;
  return Math.round(100 * Math.exp(-penalty / 70)); // smooth: never a flat 0 for a fixable app
}
function renderScore() {
  const r = state.report;
  const v = score(r);
  const ring = $("ring");
  const C = 326.7;
  if (v == null) { $("score").textContent = "--"; $("grade").textContent = "no audit yet"; ring.setAttribute("stroke-dashoffset", C); return; }
  ring.style.stroke = v >= 85 ? "var(--pass)" : v >= 55 ? "var(--high)" : "var(--critical)";
  ring.setAttribute("stroke-dashoffset", String(C * (1 - v / 100)));
  const from = Number($("score").textContent) || 0;
  const t0 = performance.now();
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / 900);
    $("score").textContent = Math.round(from + (v - from) * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  $("grade").textContent = v >= 85 ? "in good shape" : v >= 55 ? "needs work" : "high risk";
  $("c-critical").textContent = r.summary.CRITICAL;
  $("c-high").textContent = r.summary.HIGH;
  $("c-medium").textContent = r.summary.MEDIUM;
}

// ---------- steps ----------
function renderSteps(cats, progress = {}) {
  clear($("steps"));
  for (const c of cats) {
    const p = progress[c.id] || { status: "pending" };
    const icon = p.status === "done" ? "✓" : p.status === "skipped" ? "–" : "";
    const sub = p.status === "pending" ? "Waiting" : p.status === "running" ? "Scanning…" : p.status === "skipped" ? "Needs a repo" : `${p.count} finding${p.count === 1 ? "" : "s"}`;
    $("steps").append(h("div", { class: "step", data: { state: p.status, bad: p.status === "done" && p.count > 0 ? "1" : "0" } },
      h("div", { class: "icon", text: icon }), h("div", {}, h("b", { text: c.label }), h("span", { text: sub }))));
  }
}

// ---------- findings ----------
function renderFilters() {
  clear($("filters"));
  if (!state.report) return;
  const s = state.report.summary;
  const opts = [["ALL", `All ${s.total}`], ...SEV.map((x) => [x, `${x[0] + x.slice(1).toLowerCase()} ${s[x]}`])];
  for (const [val, label] of opts) {
    $("filters").append(h("button", { class: "chip", type: "button", "aria-pressed": state.filter === val, text: label, onclick: () => { state.filter = val; renderFilters(); renderFindings(); } }));
  }
}
function renderFindings() {
  const box = $("findings");
  clear(box);
  const r = state.report;
  if (!r) { box.append(h("p", { class: "empty", text: "No audit yet. Press Demo Mode, then Run Audit." })); return; }
  const list = r.findings.filter((f) => state.filter === "ALL" || f.severity === state.filter);
  if (!list.length) { box.append(h("p", { class: "empty", text: "No findings in this view." })); return; }
  let i = 0;
  for (const cat of state.categories) {
    const items = list.filter((f) => f.category === cat.id);
    if (!items.length) continue;
    box.append(h("div", { class: "group-title", text: cat.label }));
    for (const f of items) {
      const id = `d-${f.id}`;
      const fixed = state.fixedKeys ? !state.fixedKeys.has(key(f)) : null;
      const info = EXPLAIN[f.rule];
      const detail = h("div", { class: "detail", id, hidden: true },
        info ? h("div", { class: "plain" }, plainRows(info).map(([l, t]) => h("div", {}, h("strong", { text: `${l}: ` }), t))) : null,
        f.snippet ? h("div", {}, h("div", { class: "lbl", text: "Code" }), h("pre", { text: f.snippet })) : null,
        h("div", {}, h("div", { class: "lbl", text: "How to fix" }), h("div", { text: f.fix })),
        fixmatePanel(f),
        h("div", { class: "lbl", text: `${f.id} · ${f.rule}` }));
      const btn = h("button", { type: "button", "aria-expanded": "false", "aria-controls": id,
        onclick: () => { const open = btn.getAttribute("aria-expanded") === "true"; btn.setAttribute("aria-expanded", String(!open)); detail.hidden = open; } },
        h("span", { class: `sev ${f.severity.toLowerCase()}`, text: f.severity }),
        h("span", {}, h("span", { class: "ftitle" }, withTerms(f.title)), h("span", { class: "floc", text: `${f.file}:${f.line}` })),
        fixed === null ? h("span", { class: "chev", text: "›" }) : h("span", { class: fixed ? "fixed-tag" : "manual-tag", text: fixed ? "✓ Fixed" : "Manual" }));
      if (info) addTip(btn, plainRows(info));
      box.append(h("div", { class: "finding", style: false, data: {} }, btn, detail));
      box.lastChild.style.setProperty("--i", String(Math.min(i++, 12)));
    }
  }
}

// ---------- FixMate ----------
let fm = { assistants: [], marks: [] };
let fmChoice = "cursor";
const FM_TEXT = {
  awaiting: ["Awaiting fix", "Change the code, then press Rescan / Verify Fix."],
  resolved: ["Verified fixed", "The rescan no longer finds this."],
  unresolved: ["Still there", "The rescan still finds this. Generate the prompt again for a stronger one."],
  "not-checked": ["Not checked", "The tool that found this did not run in the last scan."],
};
async function fmCall(body) {
  const res = await fetch("/api/fixmate", { method: "POST", headers: { "content-type": "application/json", "x-vibeguard": "1" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "FixMate failed");
  return data;
}
async function refreshFixmate() {
  try { fm = await fmCall({ action: "status" }); } catch { fm = { assistants: [], marks: [] }; }
  renderFindings();
  const box = $("fm-status");
  clear(box);
  box.hidden = !fm.marks.length;
  for (const m of fm.marks) box.append(h("div", { class: "fm-row" }, h("span", { class: `fm-tag ${m.status}`, text: FM_TEXT[m.status][0] }), h("span", { text: `${m.title} · ${m.file}` }), h("small", { text: FM_TEXT[m.status][1] })));
}
function fixmatePanel(f) {
  if (!fm.assistants.length) return null;
  const select = h("select", { "aria-label": "AI assistant", onchange: () => (fmChoice = select.value) }, fm.assistants.map((a) => h("option", { value: a.id, text: a.label })));
  select.value = fmChoice;
  const area = h("textarea", { class: "fm-prompt", rows: "14", "aria-label": "Fix prompt", spellcheck: "false", hidden: true });
  const note = h("div", { class: "lbl", role: "status" });
  const generate = async () => {
    try {
      const data = await fmCall({ action: "prompt", id: f.id, assistant: select.value });
      area.value = data.prompt;
      area.hidden = copyBtn.hidden = markBtn.hidden = false;
      gen.textContent = "Regenerate Prompt";
      note.textContent = data.previous ? "Last fix did not work, so this prompt is stronger." : "Secrets are removed, but read it once before pasting.";
    } catch (e) { note.textContent = e.message; }
  };
  const gen = h("button", { class: "btn small", type: "button", text: "Generate Fix Prompt", onclick: generate });
  const copyBtn = h("button", { class: "btn small", type: "button", text: "Copy", hidden: true, onclick: () => copy(area.value, copyBtn) });
  const markBtn = h("button", { class: "btn small", type: "button", text: "Mark as Awaiting Fix", hidden: true, onclick: async () => {
    try { await fmCall({ action: "mark", id: f.id }); await refreshFixmate(); } catch (e) { note.textContent = e.message; }
  } });
  const rescan = h("button", { class: "btn small", type: "button", text: "Rescan / Verify Fix", onclick: runAudit });
  const mine = fm.marks.find((m) => m.key === key(f));
  return h("div", { class: "fixmate" },
    h("div", { class: "lbl", text: "FixMate: paste this into your AI coding tool" }),
    mine ? h("span", { class: `fm-tag ${mine.status}`, text: FM_TEXT[mine.status][0] }) : null,
    h("div", { class: "fm-actions" }, select, gen, copyBtn, markBtn, rescan), note, area);
}

// ---------- security areas ----------
function renderAreas() {
  const box = $("areas");
  clear(box);
  const r = state.report;
  box.hidden = !r?.areas;
  if (box.hidden) return;
  if (r.urgent.length) box.append(h("h3", { text: "Fix these first" }), h("ol", {}, r.urgent.map((u) => h("li", { text: `${u.title} (${u.file}:${u.line})` }))));
  box.append(h("h3", { text: "15 security areas" }));
  for (const a of r.areas) {
    box.append(h("details", { class: "area" },
      h("summary", {}, h("span", { class: `area-tag ${a.status.split(" ")[0].toLowerCase()}`, text: a.status }), h("span", { text: a.name }), a.count ? h("small", { text: `${a.count} found` }) : null),
      a.note ? h("p", { text: a.note }) : null,
      a.evidence.length ? h("ul", {}, a.evidence.map((e) => h("li", { text: e }))) : null,
      a.manual ? h("p", {}, h("strong", { text: "Check yourself: " }), a.manual) : null));
  }
}

// ---------- tests + diffs ----------
function badge(v, flip, i) {
  const cls = v === "PASS" ? "pass" : v === "FAIL" ? "fail" : "none";
  const b = h("span", { class: `badge ${cls}${flip ? " flip" : ""}`, text: v === "-" ? "—" : v });
  if (flip) b.style.setProperty("--i", String(i));
  return b;
}
function addTest(t, i) {
  $("tests-card").hidden = false;
  $("patch-empty").hidden = true;
  $("tests").append(h("div", { class: "trow" }, h("span", { text: t.name }), badge(t.before, false, 0), badge(t.after, true, i)));
}
function renderTests(patch) {
  clear($("tests"));
  if (!patch) return;
  const names = Object.keys({ ...patch.tests.before, ...patch.tests.after });
  names.forEach((n, i) => {
    const m = (o) => (o[n] === undefined ? "-" : o[n] ? "PASS" : "FAIL");
    addTest({ name: n, before: m(patch.tests.before), after: m(patch.tests.after) }, i);
  });
}
function lineDiff(a, b) {
  const A = a.split("\n"), B = b.split("\n");
  if (A.length * B.length > 640000) return null;
  const dp = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { out.push([" ", A[i]]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push(["-", A[i++]]);
    else out.push(["+", B[j++]]);
  }
  while (i < A.length) out.push(["-", A[i++]]);
  while (j < B.length) out.push(["+", B[j++]]);
  return out;
}
function renderDiffs(patch) {
  const box = $("diffs");
  clear(box);
  if (!patch?.changes?.length) return;
  box.append(h("h3", { text: `Before / after (${patch.changes.length} files)` }));
  for (const c of patch.changes) {
    const d = lineDiff(c.before, c.after);
    const body = h("div", { class: "diff-body", hidden: true });
    if (!d) body.append(h("div", { class: "ctx", text: "File too large to diff here." }));
    else {
      // collapse long unchanged stretches
      d.forEach(([t, line], idx) => {
        const near = d.slice(Math.max(0, idx - 2), idx + 3).some(([x]) => x !== " ");
        if (t === " " && !near) return;
        body.append(h("div", { class: t === "+" ? "add" : t === "-" ? "del" : "ctx", text: `${t} ${line}` }));
      });
    }
    const adds = d ? d.filter(([t]) => t === "+").length : 0, dels = d ? d.filter(([t]) => t === "-").length : 0;
    const btn = h("button", { type: "button", "aria-expanded": "false", onclick: () => { const o = btn.getAttribute("aria-expanded") === "true"; btn.setAttribute("aria-expanded", String(!o)); body.hidden = o; } },
      h("span", { text: c.path }), h("span", { text: c.status === "added" ? `new file · +${adds}` : `+${adds} −${dels}` }));
    box.append(h("div", { class: "diff-file" }, btn, body));
  }
}

// ---------- edge & dns ----------
async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); btn.textContent = "Copied"; setTimeout(() => (btn.textContent = "Copy"), 1400); } catch { btn.textContent = "Select and copy manually"; }
}
function renderMd(md) {
  const root = h("div", { class: "md" });
  let ul = null;
  const inline = (s) => {
    const span = document.createDocumentFragment();
    s.split(/(`[^`]+`|\*\*[^*]+\*\*)/).forEach((p) => {
      if (p.startsWith("`")) span.append(h("code", { text: p.slice(1, -1) }));
      else if (p.startsWith("**")) span.append(h("b", { text: p.slice(2, -2) }));
      else if (p) span.append(p);
    });
    return span;
  };
  for (const line of md.split("\n")) {
    if (line.startsWith("# ")) { ul = null; root.append(h("h1", { text: line.slice(2) })); }
    else if (line.startsWith("## ")) { ul = null; root.append(h("h2", { text: line.slice(3).toUpperCase() })); }
    else if (/^- \[ \] /.test(line)) { if (!ul) root.append((ul = h("ul"))); ul.append(h("li", {}, h("input", { type: "checkbox", "aria-label": "done" }), h("span", {}, inline(line.slice(6))))); }
    else if (line.startsWith("- ")) { if (!ul) root.append((ul = h("ul"))); ul.append(h("li", {}, h("span", {}, inline(line.slice(2))))); }
    else if (line.trim()) { ul = null; root.append(h("p", {}, inline(line))); }
  }
  return root;
}
async function renderEdge() {
  const r = state.report;
  const dns = $("dns-card");
  clear(dns);
  dns.append(h("h3", { text: "Email anti-phishing (SPF · DKIM · DMARC)" }));
  if (r?.dns) {
    dns.append(h("dl", { class: "kv" },
      h("dt", { text: "Domain" }), h("dd", { text: r.dns.domain }),
      h("dt", { text: "SPF" }), h("dd", { text: r.dns.spf || "not found" }),
      h("dt", { text: "DMARC" }), h("dd", { text: r.dns.dmarc || "not found" }),
      h("dt", { text: "DKIM" }), h("dd", { text: r.dns.dkimSelectorsFound?.length ? `found: ${r.dns.dkimSelectorsFound.join(", ")}` : "no common selector found" })));
  } else dns.append(h("p", { class: "empty", text: "Enter a domain in Connect and run the audit to check SPF, DKIM and DMARC (read-only DNS lookups)." }));
  const edgeF = (r?.findings || []).filter((f) => /^(dns:|url:)/.test(f.file));
  for (const f of edgeF) dns.append(h("div", { class: "finding" }, h("div", { class: "detail" }, h("div", {}, h("span", { class: `sev ${f.severity.toLowerCase()}`, text: f.severity }), " ", f.title), h("div", { class: "lbl", text: f.fix }))));

  const cf = $("cf-card");
  clear(cf);
  cf.append(h("h3", { text: "Cloudflare WAF and rate limits" }));
  const files = state.patches.filter((n) => n.startsWith("cloudflare"));
  if (!files.length) cf.append(h("p", { class: "empty", text: "Run Auto-Patch & Verify to generate the Cloudflare rules." }));
  for (const name of files) {
    const text = await (await fetch(`/api/patches/${encodeURIComponent(name)}`)).text();
    const copyBtn = h("button", { class: "btn small", type: "button", text: "Copy", onclick: () => copy(text, copyBtn) });
    cf.append(h("div", { class: "row" }, h("b", { text: name }), copyBtn), h("pre", { class: "code", tabindex: "0", text: text }));
  }
  const ck = $("check-card");
  clear(ck);
  if (state.patches.includes("HARDENING_CHECKLIST.md")) ck.append(renderMd(await (await fetch("/api/patches/HARDENING_CHECKLIST.md")).text()));
  else ck.append(h("h3", { text: "Hardening checklist" }), h("p", { class: "empty", text: "Generated after Auto-Patch & Verify." }));
}

// ---------- cloudflare apply ----------
let cfPlanId = null;
async function cfCall(action) {
  const out = $("cf-out"), show = (t) => { out.textContent = t; out.hidden = false; };
  if (action === "apply" && !window.confirm("Apply these rules to your Cloudflare domain?")) return;
  $("cf-preview").disabled = true; $("cf-apply").disabled = true;
  show(action === "apply" ? "Applying..." : "Reading your Cloudflare rules...");
  try {
    const res = await fetch(`/api/cloudflare/${action}`, { method: "POST", headers: { "content-type": "application/json", "x-vibeguard": "1" }, body: JSON.stringify({ id: cfPlanId }) });
    const j = await res.json();
    cfPlanId = res.ok && action === "preview" && j.canApply ? j.id : null;
    show(res.ok ? j.lines.join("\n") : `FAILED: ${j.error}`);
  } catch { cfPlanId = null; show("Could not reach the dashboard server."); }
  $("cf-preview").disabled = false; $("cf-apply").disabled = !cfPlanId;
}
$("cf-preview").addEventListener("click", () => cfCall("preview"));
$("cf-apply").addEventListener("click", () => cfCall("apply"));

// ---------- streaming ----------
async function stream(path, body, onEvent) {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-vibeguard": "1" }, body: JSON.stringify(body) });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || `Request failed (${res.status})`); }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) > -1) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      if (chunk.startsWith("data: ")) onEvent(JSON.parse(chunk.slice(6)));
    }
  }
}
function lock(on, label) {
  state.busy = on;
  $("run-audit").disabled = on; $("run-patch").disabled = on;
  setStatus(on ? label : $("status").dataset.state === "error" ? "Error" : "Done", on ? "busy" : $("status").dataset.state === "error" ? "error" : "ok");
}
function payload() {
  const repo = $("repo").value.trim(), domain = $("domain").value.trim(), url = $("url").value.trim();
  const mode = state.demo ? "demo" : repo ? "repo" : domain || url ? "passive" : "";
  return { mode, repo, appDir: $("appdir").value.trim() || ".", domain, url };
}
async function testGithub() {
  const repo = $("repo").value.trim(), ul = $("gh-result");
  ul.replaceChildren();
  const li = (cls, text) => { const e = document.createElement("li"); e.className = cls; e.textContent = text; ul.append(e); };
  if (!repo) return li("bad", "Type your repo above first (owner/repo).");
  $("gh-test").disabled = true;
  try {
    const res = await fetch("/api/github/check", { method: "POST", headers: { "content-type": "application/json", "x-vibeguard": "1" }, body: JSON.stringify({ repo }) });
    const j = await res.json();
    if (!res.ok) return li("bad", j.error || "Check failed");
    j.steps.forEach((x) => li(x.ok ? "ok" : "bad", (x.ok ? "✓ " : "✗ ") + x.text));
    li(j.ok ? "ok final" : "bad final", j.message);
  } catch (e) { li("bad", "Could not reach the dashboard server"); }
  finally { $("gh-test").disabled = false; }
}
$("gh-test").addEventListener("click", testGithub);
function formError(msg) { const e = $("form-error"); e.textContent = msg || ""; e.hidden = !msg; }

async function runAudit() {
  const p = payload();
  if (!p.mode) return formError("Pick Demo Mode, or enter a repo, domain or URL.");
  formError("");
  showTab("audit");
  log(`--- audit (${p.mode}) ---`);
  const progress = {};
  state.fixedKeys = null;
  renderSteps(state.categories, progress);
  lock(true, "Auditing…");
  let failed = false;
  try {
    await stream("/api/audit", p, (ev) => {
      if (ev.type === "log") log(ev.line);
      if (ev.type === "gate") { $("gate-note").textContent = ev.text; log(`[gate] ${ev.text}`); }
      if (ev.type === "category") { progress[ev.id] = ev; renderSteps(state.categories, progress); }
      if (ev.type === "report") { state.report = ev.report; state.filter = "ALL"; renderScore(); renderFilters(); renderAreas(); renderFindings(); renderEdge(); }
      if (ev.type === "error") { failed = true; formError(ev.message); setStatus("Error", "error"); log(`ERROR: ${ev.message}`); }
    });
  } catch (e) { failed = true; formError(e.message); setStatus("Error", "error"); }
  state.busy = false;
  $("run-audit").disabled = false; $("run-patch").disabled = false;
  if (!failed) { await refreshFixmate(); setStatus("Audit done", "ok"); }
}

async function runPatch() {
  const p = { ...payload(), ai: $("opt-ai").checked, openPr: $("opt-pr").checked };
  if (!state.report) { showTab("audit"); return formError("Run an audit first."); }
  if (!p.mode) return formError("Pick Demo Mode or enter a repo.");
  formError("");
  showTab("patch");
  clear($("tests")); clear($("diffs"));
  $("gate-banner").hidden = true;
  $("tests-card").hidden = true;
  $("fix-report").hidden = true; clear($("fix-report"));
  $("patch-empty").hidden = false; $("patch-empty").textContent = "Patching and running the regression tests…";
  log("--- auto-patch & verify ---");
  lock(true, "Patching…");
  let n = 0, failed = false, pr = null, gate = null, fix = null;
  try {
    await stream("/api/patch", p, (ev) => {
      if (ev.type === "log") log(ev.line);
      if (ev.type === "test") addTest(ev, n++);
      if (ev.type === "gate-result") gate = ev.passed;
      if (ev.type === "pr") pr = ev.url;
      if (ev.type === "fix-report") fix = ev.text;
      if (ev.type === "patch-report" && ev.report) {
        state.patch = ev.report; state.patches = ev.patches || [];
        renderDiffs(ev.report);
      }
      if (ev.type === "error") { failed = true; formError(ev.message); setStatus("Error", "error"); $("patch-empty").textContent = ev.message; }
    });
  } catch (e) { failed = true; formError(e.message); setStatus("Error", "error"); }
  state.busy = false; $("run-audit").disabled = false; $("run-patch").disabled = false;
  if (!failed && fix !== null) {
    showFixReport(fix, pr);
    setStatus("Needs testing", "ok");
  } else if (!failed && state.patch && p.mode === "demo") {
    const after = state.patch.summary.after;
    const sc = state.patch;
    const banner = $("gate-banner");
    banner.hidden = false;
    banner.className = `banner ${gate ? "ok" : "bad"}`;
    clear(banner);
    banner.append(gate
      ? `Verification gate passed: all security tests pass and no Critical or High findings remain (${sc.summary.before.total} → ${after.total} findings).`
      : `Verification gate blocked: ${(sc.gate?.reasons || []).join(" · ") || "tests did not pass"}.`);
    if (pr) banner.append(" ", h("a", { href: pr, target: "_blank", rel: "noopener noreferrer", text: "Open the pull request ↗" }));
    // mark findings fixed / manual and show the patched score
    state.fixedKeys = new Set(sc.remaining || []);
    setStatus(gate ? "Verified" : "Gate blocked", gate ? "ok" : "error");
    scorePatched(sc);
    renderFindings();
    renderEdge();
  } else if (!failed) setStatus("Finished", "ok");
}

// Plain-text rendering of the any-stack report (never innerHTML).
function showFixReport(text, pr) {
  const box = $("fix-report");
  clear(box);
  for (const block of text.split("\n")) {
    const line = block.trim();
    if (!line) continue;
    const clean = line.replace(/\*\*/g, "");
    if (line.startsWith("#")) box.append(h("h3", { text: clean.replace(/^#+\s*/, "") }));
    else box.append(h("p", { class: line.startsWith("- ") ? "item" : "", text: clean }));
  }
  if (pr) box.prepend(h("p", {}, h("a", { href: pr, target: "_blank", rel: "noopener noreferrer", text: "Your fix is ready: open the pull request ↗" })));
  box.hidden = false;
  $("patch-empty").hidden = true;
}

// After a patch, the score reflects the patched code's audit.
function scorePatched(sc) {
  const s = sc.summary.after;
  state.report = { ...state.report, summary: { ...state.report.summary } };
  const shown = { ...state.report, summary: { ...state.report.summary, CRITICAL: s.CRITICAL, HIGH: s.HIGH, MEDIUM: s.MEDIUM, total: s.total } };
  const saved = state.report;
  state.report = shown;
  renderScore();
  state.report = saved;
}

// ---------- wire up ----------
$("demo").addEventListener("click", () => {
  state.demo = !state.demo;
  $("demo").setAttribute("aria-pressed", String(state.demo));
  if (state.demo) { $("repo").value = ""; $("appdir").value = ""; $("gate-note").textContent = "Demo Mode: the bundled demo-app is audited. Nothing leaves your computer."; }
  else $("gate-note").textContent = "Full code audits and PRs need a repo you can push to. A URL or domain alone runs read-only checks.";
});
$("repo").addEventListener("input", () => { if ($("repo").value) { state.demo = false; $("demo").setAttribute("aria-pressed", "false"); } });
$("run-audit").addEventListener("click", runAudit);
$("run-patch").addEventListener("click", runPatch);

async function init() {
  renderSteps([], {});
  const s = await fetch("/api/state").then((r) => r.json());
  state.categories = s.categories; state.config = s.config; state.patches = s.patches;
  $("ai-hint").textContent = s.config.gemini ? "" : "(add GEMINI_API_KEY to .env)";
  $("pr-hint").textContent = s.config.github ? "" : "(add GITHUB_TOKEN to .env)";
  renderSteps(state.categories, {});
  if (s.report) { state.report = s.report; renderScore(); renderFilters(); renderAreas(); }
  await refreshFixmate(); // loads the assistant list, then draws the findings
  if (s.patch) { state.patch = s.patch; renderTests(s.patch); renderDiffs(s.patch); $("patch-empty").hidden = true; }
  renderEdge();
}
init().catch(() => setStatus("Server not reachable", "error"));
