import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { Octokit } from "@octokit/rest";
import { checkGithub } from "../src/github.js";
import { openPullRequest } from "../src/pr.js";

// Fake GitHub API: behaviour depends on the token string, so each case is one request set.
function fakeGithub() {
  const calls = [];
  const srv = http.createServer((req, res) => {
    let body = ""; req.on("data", (c) => (body += c));
    req.on("end", () => {
      const token = (req.headers.authorization || "").replace("Bearer ", "");
      const send = (code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
      calls.push({ m: req.method, u: req.url, body: body ? JSON.parse(body) : null });
      const url = decodeURIComponent(req.url);
      if (token === "bad") return send(401, { message: "Bad credentials" });
      if (url === "/user") return send(200, { login: "piyush" });
      if (url === "/repos/piyush/missing") return send(404, {});
      if (url === "/repos/piyush/readonly") return send(200, { full_name: "piyush/readonly", default_branch: "main", permissions: { push: false } });
      if (url === "/repos/piyush/old") return send(200, { full_name: "piyush/old", default_branch: "main", archived: true, permissions: { push: true } });
      if (url === "/repos/piyush/good") return send(200, { full_name: "piyush/good", default_branch: "main", private: true, permissions: { push: true } });
      if (url === "/repos/piyush/good/git/ref/heads/main") return send(200, { object: { sha: "base1" } });
      if (url === "/repos/piyush/good/git/commits/base1") return send(200, { sha: "base1", tree: { sha: "tree0" } });
      if (url === "/repos/piyush/good/git/trees") return send(201, { sha: "tree1" });
      if (url === "/repos/piyush/good/git/commits") return send(201, { sha: "commit1" });
      if (url === "/repos/piyush/good/git/refs") return send(201, { ref: "x" });
      if (url === "/repos/piyush/good/pulls") return send(201, { html_url: "https://github.com/piyush/good/pull/7" });
      send(404, { message: "unexpected " + url });
    });
  });
  return new Promise((r) => srv.listen(0, "127.0.0.1", () => r({ srv, calls, base: `http://127.0.0.1:${srv.address().port}` })));
}

test("GitHub check: good token + writable repo is connected", async (t) => {
  const { srv, base } = await fakeGithub();
  t.after(() => { srv.close(); srv.closeAllConnections(); });
  const r = await checkGithub({ token: "ok", repo: "piyush/good", apiBase: base });
  assert.equal(r.ok, true);
  assert.equal(r.defaultBranch, "main");
});

test("GitHub check: clear messages for each failure", async (t) => {
  const { srv, base } = await fakeGithub();
  t.after(() => { srv.close(); srv.closeAllConnections(); });
  const run = (token, repo) => checkGithub({ token, repo, apiBase: base });
  assert.match((await run("", "piyush/good")).message, /GITHUB_TOKEN/);
  assert.match((await run("ok", "not a repo")).message, /owner\/repo/);
  assert.match((await run("bad", "piyush/good")).message, /wrong, expired or revoked/);
  assert.match((await run("ok", "piyush/missing")).message, /not found, OR/);
  assert.match((await run("ok", "piyush/readonly")).message, /Contents: Read and write/);
  assert.match((await run("ok", "piyush/old")).message, /Archived/);
});

test("GitHub check: network failure is reported, token never appears in output", async () => {
  const r = await checkGithub({ token: "super-secret-token", repo: "piyush/good", apiBase: "http://127.0.0.1:9" });
  assert.equal(r.ok, false);
  assert.match(r.message, /Network problem/);
  assert.ok(!JSON.stringify(r).includes("super-secret-token"));
});

test("GitHub PR: real Octokit over HTTP creates branch, commit and PR in order, never touching main", async (t) => {
  const { srv, calls, base } = await fakeGithub();
  t.after(() => { srv.close(); srv.closeAllConnections(); });
  const octokit = new Octokit({ auth: "ok", baseUrl: base });
  const pr = await openPullRequest({
    octokit, owner: "piyush", repo: "good", title: "VibeGuard test", body: "body",
    files: [{ path: "app/api/x/route.js", content: "export async function GET() {}\n" }],
  });
  assert.equal(pr.url, "https://github.com/piyush/good/pull/7");
  assert.match(pr.branch, /^vibeguard\/auto-patch-/);
  const writes = calls.filter((c) => c.m !== "GET").map((c) => c.u.split("/good")[1]);
  assert.deepEqual(writes, ["/git/trees", "/git/commits", "/git/refs", "/pulls"]);
  const ref = calls.find((c) => c.u.endsWith("/git/refs")).body;
  assert.match(ref.ref, /^refs\/heads\/vibeguard\//); // only ever a NEW branch
  assert.equal(calls.find((c) => c.u.endsWith("/pulls")).body.base, "main");
  assert.equal(calls.some((c) => c.m === "PATCH"), false); // never force-moves a branch
});
