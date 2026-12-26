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
  $("protect").checked = state.installed;
  $("automerge").checked = state.auto;
  $("automerge").disabled = !state.installed;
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
const protect = (box) => act(box, "", () => call("/api/protect", { repo, on: $("protect").checked, auto: $("automerge").checked }));
$("protect").addEventListener("change", () => {
  if (!confirm($("protect").checked ? "VibeGuard will add a file to your project and save your AI keys as GitHub secrets. Continue?" : "Stop checking every push?")) return showGuard();
  protect($("protect"));
});
$("automerge").addEventListener("change", () => {
  if ($("automerge").checked && !confirm("Fixes that pass the build and tests will go into your project without asking. Tests cannot catch everything. Continue?")) return showGuard();
  protect($("automerge"));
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
      input.value = "";
    }
    $("keys-note").textContent = "Saved.";
    await showKeys();
  } catch (e) { $("keys-note").textContent = e.message; }
});
showKeys().catch(() => {});
