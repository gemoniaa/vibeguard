import test from "node:test";
import assert from "node:assert/strict";
import { acceptFix, undoFix, fixStatus, watchFix, finishFix, setProtection, needsPerson } from "../src/protect.js";
import { chainGenerate, restAll, buildChain } from "../src/chain.js";
import { checkConnections, surface, notesFor } from "../src/map.js";

const repo = "me/app";
function fake({ state = "success", changed = "new", installed = false, created = "2026-01-01", mergeable = true, since = new Date().toISOString(), open = false, file = "a.js" } = {}) {
  const calls = [];
  const pr = { number: 3, mergeable, created_at: created, html_url: "u", state: open ? "open" : "closed", head: { ref: "vibeguard/x", sha: "h", repo: { full_name: repo } }, base: { ref: "main" }, merged_at: open ? null : "2026-01-01", merge_commit_sha: "m" };
  const request = async (route, p) => {
    calls.push([route, p]);
    if (installed && route.endsWith("/contents/{path}")) return { data: { sha: "w" } };
    const gone = () => { throw Object.assign(new Error("Not Found"), { status: 404 }); };
    const data = {
      "GET /repos/{owner}/{repo}/pulls": p.state === "open" ? [pr] : [pr],
      "GET /repos/{owner}/{repo}/pulls/{pull_number}": pr,
      "GET /repos/{owner}/{repo}/pulls/{pull_number}/files": [{ filename: file }],
      "GET /repos/{owner}/{repo}/commits/{ref}/status": { statuses: state ? [{ context: "VibeGuard build check", state, updated_at: since }] : [] },
      "GET /repos/{owner}/{repo}/commits": [],
      "GET /repos/{owner}/{repo}/commits/{ref}": { parents: [{ sha: "p" }], files: [{ filename: "a.js", status: "modified", sha: "new" }] },
      "GET /repos/{owner}/{repo}/git/ref/{ref}": { object: { sha: "h2" } },
      "GET /repos/{owner}/{repo}/git/commits/{commit_sha}": { tree: { sha: `t-${p.commit_sha}` } },
      "GET /repos/{owner}/{repo}/git/trees/{tree_sha}": { tree: [{ path: "a.js", mode: "100644", sha: p.tree_sha === "t-p" ? "old" : changed }] },
      "GET /repos/{owner}/{repo}/actions/secrets/public-key": { key: "k", key_id: "1" },
    }[route];
    if (route.startsWith("GET") && !data) gone();
    return { data: data ?? { sha: "s" } };
  };
  return { octokit: { request }, calls, did: (start) => calls.filter(([r]) => r.startsWith(start)) };
}

test("only a fix that passed its test is merged", async () => {
  for (const [state, ok] of [["success", true], ["failure", false], ["pending", false], ["error", false]]) {
    const f = fake({ state });
    const run = acceptFix(f.octokit, repo, { number: 3, sha: "h" });
    if (ok) await run; else await assert.rejects(run);
    assert.equal(f.did("PUT").length, ok ? 1 : 0, state);
  }
  for (const state of ["failure", "pending", "error", null]) {
    await assert.rejects(acceptFix(fake({ state }).octokit, repo, { number: 3, sha: "h", untested: true }), undefined, String(state));
  }
  await assert.rejects(acceptFix(fake().octokit, repo, { number: 3, sha: "other" }));
  assert.equal((await fixStatus(fake({ state: null }).octokit, repo)).pending.check, "unchecked");
});

test("a waiting fix that was never tested gets its test started once", async () => {
  const old = fake({ state: null, installed: true });
  await watchFix(old.octokit, repo);
  assert.deepEqual(old.did("PATCH /repos/{owner}/{repo}/pulls").map(([, p]) => p.state), ["closed", "open"]);
  assert.equal(old.did("POST /repos/{owner}/{repo}/statuses").length, 1);
  for (const f of [fake({ state: "pending", installed: true }), fake({ state: null }), fake({ state: null, installed: true, created: new Date().toISOString() })]) {
    await watchFix(f.octokit, repo);
    assert.equal(f.did("PATCH").length + f.did("POST").length, 0);
  }
});

test("a fix that no longer fits the code is put away, and a silent test is not waited for", async () => {
  const old = fake({ state: "pending", installed: true, mergeable: false });
  assert.equal((await watchFix(old.octokit, repo)).pending, null);
  assert.deepEqual(old.did("PATCH /repos/{owner}/{repo}/pulls").map(([, p]) => p.state), ["closed"]);
  const silent = fake({ state: "pending", installed: true, since: "2026-01-01" });
  assert.equal((await watchFix(silent.octokit, repo)).pending.check, "unchecked");
  assert.equal(silent.did("PATCH").length, 0);
});

test("a fix is added only when its test passed and Fix was pressed", async () => {
  const states = (f) => f.did("PATCH /repos/{owner}/{repo}/pulls").map(([, p]) => p.state);
  const merges = (f) => f.did("PUT /repos/{owner}/{repo}/pulls/{pull_number}/merge").length;
  for (const [state, result] of [["success", "ready"], ["failure", "failed"], ["error", "untestable"], ["pending", "testing"]]) {
    const f = fake({ state, open: true });
    assert.equal((await finishFix(f.octokit, repo, 3)).state, result, state);
    assert.equal(merges(f), 0, state);
    assert.deepEqual(states(f), ["failed", "untestable"].includes(result) ? ["closed"] : [], state);
  }
  for (const state of ["failure", "error", "pending"]) {
    const f = fake({ state, open: true });
    await finishFix(f.octokit, repo, 3, { deploy: true });
    assert.equal(merges(f), 0, state);
  }
  const passed = fake({ state: "success", open: true });
  assert.equal((await finishFix(passed.octokit, repo, 3, { deploy: true })).state, "added");
  assert.equal(merges(passed), 1);
  const stopped = fake({ state: "success", open: true });
  assert.equal((await finishFix(stopped.octokit, repo, 3, { stop: true })).state, "stopped");
  assert.deepEqual(states(stopped), ["closed"]);
  assert.equal((await finishFix(fake({ state: "success", open: true, file: "supabase/1.sql" }).octokit, repo, 3)).database, true);
  const fresh = fake({ state: null, open: true });
  assert.equal((await finishFix(fresh.octokit, repo, 3)).state, "testing");
  assert.equal(fresh.did("PUT /repos/{owner}/{repo}/contents/{path}").length, 1);
  assert.deepEqual(states(fresh), ["closed", "open"]);
});

test("undo restores the old file and refuses if it changed since", async () => {
  const f = fake();
  await undoFix(f.octokit, repo, 3);
  assert.equal(f.did("POST /repos/{owner}/{repo}/git/trees")[0][1].tree[0].sha, "old");
  const edited = fake({ changed: "edited" });
  await assert.rejects(undoFix(edited.octokit, repo, 3), /changed after/);
  assert.equal(edited.did("PATCH /repos/{owner}/{repo}/git/refs").length, 0);
});

test("auto-protect installs the workflow with keys sealed, auto-merge off by default", async () => {
  const f = fake();
  await setProtection(f.octokit, repo, { on: true, keys: { GEMINI_API_KEY: "plain" }, encrypt: async () => "sealed" });
  assert.ok(!JSON.stringify(f.calls).includes("plain"));
  assert.ok(f.calls.some(([, p]) => p.name === "VIBEGUARD_AUTO_MERGE" && p.value === "false"));
  assert.equal(f.did("PUT /repos/{owner}/{repo}/contents").length, 1);
  assert.equal(needsPerson(["lib/util.js"]), "");
  assert.equal(needsPerson(["app/api/login/route.js"]), "");
  assert.ok(needsPerson(["db/x.sql"]));
});

test("the chain moves to the next AI on a limit and rests the busy one", async () => {
  restAll();
  const chain = [{ name: "A", type: "openai", base: "https://a", model: "a", apiKey: "k" }, { name: "B", type: "openai", base: "https://b", model: "b", apiKey: "k" }];
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(url);
    return url.startsWith("https://a") ? { ok: false, status: 429 } : { ok: true, json: async () => ({ choices: [{ message: { content: "[]" } }] }) };
  };
  for (let i = 0; i < 2; i++) assert.equal((await chainGenerate({ chain, system: "s", build: () => "p", fetchImpl })).name, "B");
  assert.equal(seen.filter((u) => u.startsWith("https://a")).length, 1);
  restAll();
});

test("an edit may not remove exports or routes; callers are listed", () => {
  assert.throws(() => checkConnections("export function a(){}\nexport const b = 1;", "export function a(){}"), /b/);
  assert.throws(() => checkConnections('app.post("/x", f)', 'app.get("/x", f)'), /POST/);
  assert.deepEqual(surface("export default function x(){}").includes("default"), true);
  const map = { "app/api/x/route.js": { imports: [], exports: ["GET"], calls: [] }, "app/page.js": { imports: [], exports: [], calls: ["/api/x"] } };
  assert.match(notesFor(map, "app/api/x/route.js"), /Used by: app\/page\.js/);
});

test("the shared server is asked with the GitHub sign-in, and a person's own key comes first", async () => {
  restAll();
  const chain = buildChain({ GITHUB_TOKEN: "t", GEMINI_API_KEY: "k" });
  assert.deepEqual(chain.map((p) => p.type), ["gemini", "gemini", "server"]);
  const server = chain.find((p) => p.type === "server");
  const old = process.env.GITHUB_TOKEN;
  process.env.GITHUB_TOKEN = "t";
  let sent;
  const answer = await chainGenerate({ chain: [server], system: "s", build: () => "File: a.js", fetchImpl: async (url, o) => { sent = o; return { ok: true, json: async () => ({ text: "[]" }) }; } });
  if (old === undefined) delete process.env.GITHUB_TOKEN; else process.env.GITHUB_TOKEN = old;
  assert.equal(answer.name, "VibeGuard AI");
  assert.equal(sent.headers["x-github-token"], "t");
  restAll();
});

test("only free services are in the chain, and a small one is skipped when the prompt is too big", async () => {
  restAll();
  const chain = buildChain({ GEMINI_API_KEY: "g", GROQ_API_KEY: "q", OPENROUTER_API_KEY: "o", NVIDIA_API_KEY: "n" });
  assert.deepEqual(chain.map((p) => p.name), ["Gemini Flash", "Gemini Flash-Lite", "GPT-OSS (Groq)", "Qwen (Groq)", "OpenRouter free"]);
  const asked = [];
  const answer = await chainGenerate({ chain: [chain[2], chain[4]], system: "s", build: () => "x".repeat(20000),
    fetchImpl: async (url) => { asked.push(url); return { ok: true, json: async () => ({ choices: [{ message: { content: "[]" } }] }) }; } });
  assert.equal(answer.name, "OpenRouter free");
  assert.equal(asked.length, 1);
  restAll();
});
