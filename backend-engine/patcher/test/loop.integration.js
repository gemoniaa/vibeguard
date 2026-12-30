// End-to-end proof of the agentic loop WITHOUT a real API key.
// A fake Gemini server answers badly on purpose: turn 1 = broken code (build fails),
// turn 2 = valid but insecure code (tests fail), turn 3 = a good fix.
// Run:  npm run test:loop   (takes a few minutes: it runs real npm install + next build)
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const patcher = path.resolve(here, "..");
const repo = path.resolve(patcher, "..");
const GOOD = { profile: "profile.route.js", invoices: "invoice.route.js", checkout: "checkout.route.js" };

const calls = {}; // file -> [prompts]
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const prompt = JSON.parse(body).contents[0].parts[0].text;
    const file = prompt.match(/^File: (.+)$/m)[1];
    (calls[file] ||= []).push(prompt);
    const n = calls[file].length;
    const key = Object.keys(GOOD).find((k) => file.includes(k));
    let code;
    if (n === 1) code = "export async function POST(request) {\n  const x = ;\n}\n"; // syntax error
    else if (n === 2) code = fs.readFileSync(path.join(repo, "demo-app", file), "utf8"); // original, still vulnerable
    else code = fs.readFileSync(path.join(patcher, "templates/routes", GOOD[key]), "utf8"); // correct
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: "```js\n" + code + "\n```" }] } }] }));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));

const data = fs.mkdtempSync(path.join(os.tmpdir(), "vg-loop-"));
const audit = spawnSync(process.execPath, [path.join(repo, "auditor/src/index.js"), "--target", path.join(repo, "demo-app"), "--out", path.join(data, "findings.json")], { encoding: "utf8" });
assert.equal(audit.status, 0, "audit failed");

console.log("Running the agentic loop against a fake Gemini (a few minutes)...\n");
// async spawn: the fake Gemini server lives in THIS process, so we must not block the event loop
const run = await new Promise((resolve) => {
  const p = spawn(process.execPath, [path.join(patcher, "src/index.js"), "--target", path.join(repo, "demo-app"), "--data", data, "--ai"], {
    env: { ...process.env, GEMINI_API_KEY: "fake-test-key", GEMINI_API_BASE: `http://127.0.0.1:${server.address().port}`, GEMINI_MODEL: "fake-model" },
  });
  let stdout = "", stderr = "";
  p.stdout.on("data", (d) => (stdout += d));
  p.stderr.on("data", (d) => (stderr += d));
  const timer = setTimeout(() => p.kill(), 900000);
  p.on("close", (status) => { clearTimeout(timer); resolve({ status, stdout, stderr }); });
});
server.close();
console.log(run.stdout.split("\n").filter((l) => /Turn|build:|sending|Falling|GATE|Agent|note:|- app\//.test(l)).join("\n"));

const report = JSON.parse(fs.readFileSync(path.join(data, "patch-report.json"), "utf8"));
const checkoutPrompts = calls["app/api/checkout/route.js"];
if (process.env.VG_DEBUG) console.log(JSON.stringify(report.agent.turns, null, 1));
assert.equal(run.status, 0, "patcher should exit 0 (gate passed)\n" + run.stderr);
assert.equal(report.agent.turns.length, 3, "expected exactly 3 AI turns");
assert.equal(report.agent.final, "ai", "final patch should come from the AI, not the fallback");
assert.deepEqual(report.agent.turns.map((t) => t.build), ["FAIL", "pass", "pass"]);
assert.ok(report.agent.turns[1].testsFailing.length > 0, "turn 2 should fail tests");
assert.equal(report.agent.turns[2].testsFailing.length, 0, "turn 3 should pass");
assert.match(checkoutPrompts[1], /next build FAILED/, "turn 2 prompt must contain the build error");
assert.match(checkoutPrompts[1], /Your previous version/, "turn 2 prompt must include the previous attempt");
assert.match(checkoutPrompts[2], /TEST FAILED: SEC:/, "turn 3 prompt must contain the failing tests");
assert.equal(report.gate.passed, true);
console.log("\nLOOP TEST PASSED: build error -> test failure -> fixed in turn 3, errors were fed back each time.");
