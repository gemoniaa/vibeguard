// Accept a fix, undo it, and switch auto-protect on or off, all through the GitHub API.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const CHECK = "VibeGuard build check";
export const WORKFLOW = ".github/workflows/vibeguard-protect.yml";
/** Database and pipeline changes are never merged by themselves: Undo cannot take back a database change. */
const SENSITIVE = /\.sql$|prisma|migration|\.rules$|\.env|^\.github\//i;
export function needsPerson(files) {
  const risky = files.filter((f) => SENSITIVE.test(f));
  return risky.length ? `it changes database or settings files (${risky.join(", ")})` : "";
}

const api = (octokit, repository) => {
  const [owner, repo] = repository.split("/");
  return async (route, params = {}) => (await octokit.request(route, { owner, repo, ...params })).data;
};
const ours = (pr, repository) => pr.head.ref.startsWith("vibeguard/") && pr.head.repo?.full_name === repository;
const missing = (e) => { if (e.status === 404) return null; throw e; };

export async function fixStatus(octokit, repository) {
  const call = api(octokit, repository);
  const open = (await call("GET /repos/{owner}/{repo}/pulls", { state: "open", per_page: 30 })).find((p) => ours(p, repository));
  const installed = !!(await call("GET /repos/{owner}/{repo}/contents/{path}", { path: WORKFLOW }).catch(missing));
  const auto = (await call("GET /repos/{owner}/{repo}/actions/variables/{name}", { name: "VIBEGUARD_AUTO_MERGE" }).catch(() => null))?.value === "true";
  let pending = null;
  if (open) {
    const files = (await call("GET /repos/{owner}/{repo}/pulls/{pull_number}/files", { pull_number: open.number, per_page: 100 }));
    const mark = (await call("GET /repos/{owner}/{repo}/commits/{ref}/status", { ref: open.head.sha })).statuses.find((s) => s.context === CHECK);
    const state = mark?.state;
    const check = { success: "passed", failure: "failed", error: "unchecked", pending: "waiting" }[state] || (installed ? "waiting" : "unchecked");
    // protection is on but nothing ever tested this fix (it is older than the protection, or the run never started)
    const untried = installed && !state && Date.now() - Date.parse(open.created_at) > UNTRIED_AFTER;
    pending = { number: open.number, sha: open.head.sha, url: open.html_url, check, untried, since: mark?.updated_at || open.created_at, warning: needsPerson(files.map((f) => f.filename)),
      files: files.map((f) => ({ name: f.filename, patch: (f.patch || "").slice(0, 4000) })) };
  }
  const merged = (await call("GET /repos/{owner}/{repo}/pulls", { state: "closed", sort: "updated", direction: "desc", per_page: 30 }))
    .filter((p) => p.merged_at && ours(p, repository)).sort((a, b) => b.merged_at.localeCompare(a.merged_at))[0];
  let last = null;
  if (merged) {
    const recent = await call("GET /repos/{owner}/{repo}/commits", { per_page: 50 });
    if (!recent.some((c) => c.commit.message.includes(`Undo VibeGuard fix #${merged.number} `))) last = { number: merged.number, url: merged.html_url, when: merged.merged_at };
  }
  return { pending, last, installed, auto };
}

const UNTRIED_AFTER = 10 * 60000;
const NO_ANSWER_AFTER = 25 * 60000;

/** What the screen asks for: the status, after dealing with a waiting fix that could otherwise wait forever. */
export async function watchFix(octokit, repository) {
  const status = await fixStatus(octokit, repository);
  if (!status.pending) return status;
  const call = api(octokit, repository);
  const { number, sha, check, since, untried } = status.pending;
  const pull = (state) => call("PATCH /repos/{owner}/{repo}/pulls/{pull_number}", { pull_number: number, state });
  const mark = (state, description) => call("POST /repos/{owner}/{repo}/statuses/{sha}", { sha, state, context: CHECK, description });
  try {
    // the code changed since this fix was written: GitHub can neither test nor merge it, so it is put away
    if ((await call("GET /repos/{owner}/{repo}/pulls/{pull_number}", { pull_number: number })).mergeable === false) {
      await pull("closed");
      return { ...status, pending: null };
    }
    // a test that never reported back is not waited for forever
    if (check === "waiting" && !untried && since && Date.now() - Date.parse(since) > NO_ANSWER_AFTER) {
      await mark("error", "The test did not run");
      return { ...status, pending: { ...status.pending, check: "unchecked" } };
    }
    if (!untried) return status;
    // marked first, so it is started only once
    await mark("pending", "Test started by VibeGuard");
    await pull("closed");
    // GitHub runs the test when a pull request is opened again
    await pull("open").catch(() => pull("open"));
  } catch (e) {
    console.error(`VibeGuard could not look after the waiting fix: ${e.message}`);
  }
  return status;
}

const setPull = (call, number, state) => call("PATCH /repos/{owner}/{repo}/pulls/{pull_number}", { pull_number: number, state });
export const TEST_WORKFLOW = ".github/workflows/vibeguard-test.yml";

/** A project needs one workflow that can test a fix. Always protect has its own; otherwise the small test file is added. */
async function ensureTest(call) {
  for (const file of [WORKFLOW, TEST_WORKFLOW]) {
    if (await call("GET /repos/{owner}/{repo}/contents/{path}", { path: file }).catch(missing)) return;
  }
  const content = fs.readFileSync(path.join(here, "../templates/ci/vibeguard-test.yml"));
  try {
    await call("PUT /repos/{owner}/{repo}/contents/{path}", { path: TEST_WORKFLOW, message: "Add VibeGuard test [vibeguard undo]", content: content.toString("base64") });
  } catch (e) {
    if (e.status === 403 || e.status === 404) throw new Error("GitHub did not allow it. Disconnect GitHub in Settings, connect again, then press Fix my app.");
    throw e;
  }
}

/**
 * Carries one fix to the end. Asked again and again while it is "testing", then "ready".
 * It is added only when its test passed and the person pressed Fix (deploy). A fix that cannot be used is closed, so nothing is left waiting.
 */
export async function finishFix(octokit, repository, number, { deploy = false, stop = false } = {}) {
  const call = api(octokit, repository);
  const pr = await call("GET /repos/{owner}/{repo}/pulls/{pull_number}", { pull_number: number });
  if (!ours(pr, repository)) throw new Error("That is not a VibeGuard fix.");
  if (pr.merged_at) return { state: "added" };
  if (pr.state === "closed") return { state: "gone" };
  const sha = pr.head.sha;
  const close = async (state) => { await setPull(call, number, "closed"); return { state }; };
  if (stop) return close("stopped");
  if (pr.mergeable === false) return close("outdated");
  const mark = (await call("GET /repos/{owner}/{repo}/commits/{ref}/status", { ref: sha })).statuses.find((s) => s.context === CHECK);
  if (mark?.state === "success") {
    const files = await call("GET /repos/{owner}/{repo}/pulls/{pull_number}/files", { pull_number: number, per_page: 100 });
    // "database": the screen says that Undo cannot take that part back
    if (!deploy) return { state: "ready", database: !!needsPerson(files.map((f) => f.filename)) };
    await call("PUT /repos/{owner}/{repo}/pulls/{pull_number}/merge", { pull_number: number, sha, merge_method: "squash" });
    return { state: "added" };
  }
  if (mark?.state === "failure") return close("failed");
  if (mark?.state === "error") return close("untestable");
  if (mark) {
    if (Date.now() - Date.parse(mark.updated_at) > NO_ANSWER_AFTER) return close("untestable");
    return { state: "testing", since: mark.updated_at };
  }
  await ensureTest(call);
  await call("POST /repos/{owner}/{repo}/statuses/{sha}", { sha, state: "pending", context: CHECK, description: "Test started by VibeGuard" });
  // GitHub runs the test when a pull request is opened again
  await setPull(call, number, "closed");
  await setPull(call, number, "open").catch(() => setPull(call, number, "open"));
  return { state: "testing", since: new Date().toISOString() };
}

/** Merges only the exact version that was checked. A fix that has not passed its test is never merged. */
export async function acceptFix(octokit, repository, { number, sha }) {
  const { pending } = await fixStatus(octokit, repository);
  if (!pending || pending.number !== number || pending.sha !== sha) throw new Error("The fix changed. Look at it again.");
  if (pending.check === "failed") throw new Error("Not merged: your app fails to build or test with this fix.");
  if (pending.check === "waiting") throw new Error("Not merged yet: the check is still running. Try again in a few minutes.");
  if (pending.check !== "passed") throw new Error("Not merged: this fix could not be tested.");
  await api(octokit, repository)("PUT /repos/{owner}/{repo}/pulls/{pull_number}/merge", { pull_number: number, sha, merge_method: "squash" });
}

/** A new commit that puts the fixed files back. Nothing in the history is deleted. */
export async function undoFix(octokit, repository, number) {
  const call = api(octokit, repository);
  const pr = await call("GET /repos/{owner}/{repo}/pulls/{pull_number}", { pull_number: number });
  if (!pr.merged_at || !ours(pr, repository)) throw new Error("That is not a merged VibeGuard fix.");
  const fix = await call("GET /repos/{owner}/{repo}/commits/{ref}", { ref: pr.merge_commit_sha });
  const branch = pr.base.ref;
  const head = (await call("GET /repos/{owner}/{repo}/git/ref/{ref}", { ref: `heads/${branch}` })).object.sha;
  const tree = async (commit) => {
    const sha = (await call("GET /repos/{owner}/{repo}/git/commits/{commit_sha}", { commit_sha: commit })).tree.sha;
    const t = await call("GET /repos/{owner}/{repo}/git/trees/{tree_sha}", { tree_sha: sha, recursive: "1" });
    if (t.truncated) throw new Error("This project is too large to undo from here. Use Revert on GitHub.");
    return { sha, files: new Map(t.tree.map((x) => [x.path, x])) };
  };
  const before = await tree(fix.parents[0].sha), now = await tree(head);
  const restore = fix.files.map((f) => {
    if (now.files.get(f.filename)?.sha !== (f.status === "removed" ? undefined : f.sha)) throw new Error(`Not undone: ${f.filename} was changed after the fix. Use Revert on GitHub.`);
    const old = before.files.get(f.filename);
    return { path: f.filename, type: "blob", mode: old?.mode || "100644", sha: old?.sha || null };
  });
  // auto-merge goes off first, so the same fix cannot come straight back
  await setVariable(call, "VIBEGUARD_AUTO_MERGE", "false").catch(() => {});
  const next = await call("POST /repos/{owner}/{repo}/git/trees", { base_tree: now.sha, tree: restore });
  const commit = await call("POST /repos/{owner}/{repo}/git/commits", { message: `Undo VibeGuard fix #${number} [vibeguard undo]`, tree: next.sha, parents: [head] });
  await call("PATCH /repos/{owner}/{repo}/git/refs/{ref}", { ref: `heads/${branch}`, sha: commit.sha });
}

/** Which of these projects have Always protect on. A project that cannot be read is not called "off". */
export async function protectedList(octokit, repositories) {
  const on = [];
  let unknown = 0;
  for (let i = 0; i < repositories.length; i += 6) {
    await Promise.all(repositories.slice(i, i + 6).map(async (r) => {
      try {
        if (await api(octokit, r)("GET /repos/{owner}/{repo}/contents/{path}", { path: WORKFLOW }).catch(missing)) on.push(r);
      } catch { unknown++; }
    }));
  }
  return { on: on.sort(), unknown };
}

async function setVariable(call, name, value) {
  try { await call("PATCH /repos/{owner}/{repo}/actions/variables/{name}", { name, value }); }
  catch (e) { if (e.status !== 404) throw e; await call("POST /repos/{owner}/{repo}/actions/variables", { name, value }); }
}

async function seal(publicKey, value) {
  const sodium = createRequire(import.meta.url)("libsodium-wrappers");
  await sodium.ready;
  const key = sodium.from_base64(publicKey, sodium.base64_variants.ORIGINAL);
  return sodium.to_base64(sodium.crypto_box_seal(sodium.from_string(value), key), sodium.base64_variants.ORIGINAL);
}

export async function setProtection(octokit, repository, { on, auto = false, appDir = ".", keys = {}, tool = "gemoniaa/vibeguard", encrypt = seal }) {
  const call = api(octokit, repository);
  const existing = await call("GET /repos/{owner}/{repo}/contents/{path}", { path: WORKFLOW }).catch(missing);
  try {
    if (!on) {
      await setVariable(call, "VIBEGUARD_AUTO_MERGE", "false");
      if (existing) await call("DELETE /repos/{owner}/{repo}/contents/{path}", { path: WORKFLOW, sha: existing.sha, message: "Turn off VibeGuard auto-protect [vibeguard undo]" });
      return;
    }
    for (const [n, v] of [["VIBEGUARD_REPO", tool], ["APP_DIR", appDir], ["VIBEGUARD_AUTO_MERGE", String(!!auto)]]) await setVariable(call, n, v);
    const pub = await call("GET /repos/{owner}/{repo}/actions/secrets/public-key");
    for (const [name, value] of Object.entries(keys)) {
      await call("PUT /repos/{owner}/{repo}/actions/secrets/{secret_name}", { secret_name: name, encrypted_value: await encrypt(pub.key, value), key_id: pub.key_id });
    }
    await call("PUT /repos/{owner}/{repo}/actions/permissions/workflow", { default_workflow_permissions: "read", can_approve_pull_request_reviews: true });
    const content = fs.readFileSync(path.join(here, "../templates/ci/vibeguard-protect.yml"), "utf8");
    if (!existing || Buffer.from(existing.content, "base64").toString() !== content) {
      await call("PUT /repos/{owner}/{repo}/contents/{path}", { path: WORKFLOW, sha: existing?.sha, message: "Turn on VibeGuard auto-protect", content: Buffer.from(content).toString("base64") });
    }
  } catch (e) {
    if (e.status === 403 || (e.status === 404 && /workflow|contents/i.test(e.message))) {
      throw new Error("GitHub did not allow it. Sign out, sign in again (this adds the new permission), then retry.");
    }
    throw e;
  }
}

export async function client(token) {
  if (!token) throw new Error("Sign in with GitHub first.");
  const { Octokit } = await import("@octokit/rest");
  return new Octokit({ auth: token, log: { debug() {}, info() {}, warn() {}, error() {} } });
}
