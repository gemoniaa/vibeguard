// Accept a fix, undo it, switch auto-protect, and save AI keys.
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

async function call(path, body) {
  const res = await fetch(path, body && { method: "POST", headers: { "content-type": "application/json", "x-vibeguard": "1" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

const WORDS = {
  passed: "Tested: your app still builds and its tests pass.",
  waiting: "Testing the fix now. This takes a few minutes.",
  failed: "Do not use this fix: your app fails with it.",
  unchecked: "This fix could not be tested. Turn on auto-protect to test fixes, or try it yourself.",
};
let repo = "", state = null;

export async function showGuard(name = repo) {
  repo = name; $("guard").hidden = !repo;
  if (!repo) return;
  $("guard-status").textContent = "Looking at your project…";
  try { state = await call(`/api/fixes?repo=${encodeURIComponent(repo)}`); } catch (e) { $("guard-status").textContent = e.message; return; }
  const { pending, last } = state;
  $("guard-status").textContent = pending ? `A fix is waiting. ${WORDS[pending.check]}${pending.warning ? ` Look carefully: ${pending.warning}.` : ""}` : "No fix is waiting.";
  $("guard-changes").hidden = !pending;
  $("guard-files").replaceChildren(...(pending?.files || []).map((f) => el("div", {}, el("p", { className: "where", textContent: f.name }), el("pre", { textContent: f.patch }))));
  $("accept").hidden = !pending || pending.check === "failed" || pending.check === "waiting";
  $("accept").textContent = pending?.check === "passed" ? "Accept fix" : "Accept without testing";
  $("undo").hidden = !last;
  $("activate").hidden = state.installed;
  $("deactivate").hidden = !state.installed;
  $("protect-state").textContent = state.installed ? "VibeGuard is active on this project." : "VibeGuard is off for this project.";
  $("automerge").checked = state.installed ? state.auto : true; // on unless the person unticks it
  clearTimeout(showGuard.timer);
  if (pending?.check === "waiting") showGuard.timer = setTimeout(() => showGuard(), 15000);
}

async function act(button, question, job) {
  if (question && !confirm(question)) return;
  button.disabled = true;
  let message = "";
  try { await job(); } catch (e) { message = e.message; }
  button.disabled = false;
  await showGuard();
  $("guard-note").textContent = message;
}

$("accept").addEventListener("click", () => {
  const { number, sha, check, warning } = state.pending, untested = check !== "passed";
  const question = [untested ? "This fix was NOT tested and may break your app." : "Add this fix to your project?", warning && `Note: ${warning}.`, "Your live site may update right away."].filter(Boolean).join("\n");
  act($("accept"), question, () => call("/api/accept", { repo, number, sha, untested }));
});
$("undo").addEventListener("click", () => act($("undo"), "Put your code back to how it was before the last fix? Automatic merging will be turned off.", () => call("/api/undo", { repo, number: state.last.number })));
const protect = (button, on) => act(button, "", async () => {
  await call("/api/protect", { repo, on, auto: on && $("automerge").checked });
  $("protect-note").textContent = on ? "Activated. The first check and fix is now running on GitHub. It takes a few minutes." : "Turned off.";
});
async function act2(button, on) {
  $("protect-note").textContent = "";
  await protect(button, on);
  if ($("guard-note").textContent) $("protect-note").textContent = $("guard-note").textContent;
}
const AUTO_WARNING = "Fixes that pass the build and tests will go into your project without asking. Tests cannot catch everything. Continue?";
$("activate").addEventListener("click", () => {
  const auto = $("automerge").checked ? " Fixes that pass your app's build and tests will be added without asking, and your live site may update. Tests cannot catch everything. Database changes still wait for you." : "";
  if (confirm(`VibeGuard will add a file to your project and save your AI keys as GitHub secrets.${auto} Continue?`)) act2($("activate"), true);
});
$("deactivate").addEventListener("click", () => { if (confirm("Stop protecting this project?")) act2($("deactivate"), false); });
$("automerge").addEventListener("change", () => {
  if ($("automerge").checked && !confirm(AUTO_WARNING)) { $("automerge").checked = false; return; }
  if (state?.installed) act2($("automerge"), true);
});
/** The waiting-fix card follows the person between the two features. */
export function placeGuard(view) {
  if (view !== "home" && view !== "protect") return;
  const signedIn = !$("project").hidden;
  $("need-signin").hidden = signedIn; $("protect-box").hidden = !signedIn;
  (view === "protect" ? $("protect-slot") : $("view-home")).append($("guard"));
  if (view === "protect") {
    $("protect-repo").replaceChildren(...[...$("repo").options].map((o) => new Option(o.text, o.value)));
    $("protect-repo").value = $("repo").value;
  }
  showGuard(signedIn ? $("repo").value : "");
}
$("protect-repo").addEventListener("change", () => {
  $("repo").value = $("protect-repo").value;
  $("protect-note").textContent = ""; $("guard-note").textContent = "";
  $("activate").hidden = $("deactivate").hidden = true; $("protect-state").textContent = "";
  showGuard($("repo").value);
});
$("repo").addEventListener("change", () => { $("guard-note").textContent = ""; showGuard($("repo").value); });

async function showKeys() {
  const saved = await call("/api/keys");
  for (const input of document.querySelectorAll("[data-key]")) input.placeholder = saved[input.dataset.key] ? "Saved. Paste a new key to replace it." : "Paste your key";
}
$("save-keys").addEventListener("click", async () => {
  try {
    for (const input of document.querySelectorAll("[data-key]")) {
      if (input.value.trim()) await call("/api/keys", { name: input.dataset.key, value: input.value.trim() });
      // Star verification controls access to the existing API key section.
const openKeys = () => {
  $("review-step").hidden = true;
  $("opening").hidden = true;
  $("key-step").hidden = false;
};

const starred = () =>
  call("/api/starred").then((r) => r.starred, () => false);

let visiting = false;

async function cameBack() {
  if (!visiting) return;

  const gave = await starred();

  if (gave) {
    visiting = false;
    $("thanks").hidden = false;
    $("review-step").hidden = true;
    $("opening").hidden = false;

    setTimeout(openKeys, 1500);
  } else {
    $("thanks").hidden = true;
    $("opening").hidden = true;
    $("review-step").hidden = false;
    // Keep API keys locked.
  }
}

$("review").addEventListener("click", () => {
  visiting = true;
  window.open(
    "https://github.com/gemoniaa/vibeguard",
    "_blank",
    "noopener"
  );
});

window.addEventListener("focus", cameBack);

// Check existing star status when opening AI Setup.
starred().then((gave) => {
  $("thanks").hidden = !gave;
  if (gave) openKeys();
});}
$("review").addEventListener("click", () => {
  visiting = true;
  window.open("https://github.com/gemoniaa/vibeguard", "_blank", "noopener");
});
window.addEventListener("focus", cameBack);
try { if (localStorage.getItem("reviewed")) openKeys(); } catch { /* fine */ }
starred().then((gave) => { $("thanks").hidden = !gave; });
