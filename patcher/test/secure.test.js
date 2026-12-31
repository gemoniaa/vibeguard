import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { securePr, liveChecks } from "../src/secure.js";
import { walk } from "../../auditor/src/util.js";
import { scanSaas } from "../../auditor/src/scanners/saas.js";
import { parseNpmAudit } from "../../auditor/src/scanners/deps.js";

function project(t, map) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [n, body] of Object.entries(map)) {
    fs.mkdirSync(path.dirname(path.join(dir, n)), { recursive: true });
    fs.writeFileSync(path.join(dir, n), body);
  }
  return dir;
}

test("SaaS, token, TLS and .env checks", (t) => {
  const dir = project(t, { "a.js": "const { plan } = req.body;\njwt.decode(token);\nnew Agent({ rejectUnauthorized: false });\nres.redirect(req.query.next);\n", ".env": "A=1\n" });
  assert.deepStrictEqual(scanSaas(dir, walk(dir)).map((f) => f.rule).sort(), ["AUTH-002", "REDIR-001", "SAAS-001", "SECRET-005", "TLS-001"]);
});

test("only serious direct packages are reported", () => {
  const found = parseNpmAudit({ vulnerabilities: { a: { name: "a", isDirect: true, severity: "critical" }, b: { name: "b", isDirect: false, severity: "high" }, c: { name: "c", isDirect: true, severity: "low" } } }, "package-lock.json");
  assert.deepStrictEqual(found.map((f) => f.title), ['Package "a" has a known security hole']);
});

test("repo fix opens a PR with only the changed files, inside the app folder", async (t) => {
  const src = project(t, { "web/a.html": "<script>\nconst escapeHtml = (s) => String(s);\nconst name = location.hash;\nel.innerHTML = `<b>${name}</b>`;\n</script>\n", "web/same.txt": "x", "web/.env": "SECRET=1" });
  let tree;
  const ok = (data) => async () => ({ data });
  const octokit = { rest: { repos: { get: ok({ default_branch: "main" }) }, pulls: { create: ok({ html_url: "url" }) },
    git: { getRef: ok({ object: { sha: "1" } }), getCommit: ok({ tree: { sha: "2" } }), createCommit: ok({ sha: "3" }), createRef: ok({}),
      createTree: async (o) => { tree = o.tree; return { data: { sha: "4" } }; } } } };
  const edits = JSON.stringify([{ find: "${name}", replace: "${escapeHtml(name)}" }]);
  const fetchImpl = async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: edits }] } }] }) });
  const r = await securePr({ src, appDir: "web", owner: "o", repo: "r", config: { apiKey: "k", model: "m" }, octokit, fetchImpl });
  assert.strictEqual(r.pr.url, "url");
  assert.deepStrictEqual(tree.map((f) => f.path).sort(), ["web/a.html", "web/vercel.json"]);
});

test("live link and domain results are reported, and a failure is not hidden", async () => {
  const r = await liveChecks({ url: "https://x.test", domain: "x.test",
    headers: async () => [{ rule: "LIVE-001" }], dns: async () => { throw new Error("offline"); } });
  assert.deepStrictEqual(r.findings.map((f) => f.rule), ["LIVE-001"]);
  assert.match(r.notes.join(" "), /x\.test checked.*NOT checked: offline/);
});
