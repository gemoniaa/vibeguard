// Full path with a fake local Ollama: the "model" answers with our verified template for each file.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const tpl = (n) => fs.readFileSync(path.join(here, "../templates/routes", n), "utf8");
const pick = (p) => /profile/.test(p) ? "profile.route.js" : /invoices/.test(p) ? "invoice.route.js" : "checkout.route.js";

let calls = 0;
const srv = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (req.url === "/api/tags") return res.end(JSON.stringify({ models: [{ name: "fake:1b" }] }));
    calls++;
    const file = (JSON.parse(body).prompt.match(/^File: (.+)$/m) || [])[1] || "";
    res.end(JSON.stringify({ response: tpl(pick(file)) }));
  });
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const env = { ...process.env, OLLAMA_HOST: `http://127.0.0.1:${srv.address().port}`, OLLAMA_MODEL: "fake:1b" };
const run = (args) => new Promise((resolve) => {
  const p = spawn("node", args, { cwd: path.join(root, "patcher"), env });
  let out = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  p.on("close", (code) => resolve({ code, out }));
});

const data = path.join(root, "data");
await run(["../auditor/src/index.js", "--target", "../demo-app", "--data", "../data"]).catch(() => {});
const r = await run(["src/index.js", "--target", "../demo-app", "--agent", "ollama", "--no-build"]);
const ok = r.code === 0 && /GATE: PASSED/.test(r.out) && /Turn 1\/3 \(Ollama/.test(r.out) && calls >= 3;
console.log(r.out.split("\n").filter((l) => /Turn|Agent:|GATE|written by AI|not ready/.test(l)).join("\n"));
const off = await run(["src/index.js", "--target", "../demo-app", "--agent", "teammate"]);
const offOk = off.code === 1 && /not ready/.test(off.out);
srv.close();
console.log(ok && offOk ? "\nAGENT SLOT TEST PASSED" : `\nAGENT SLOT TEST FAILED (ollama ok=${ok}, placeholder blocked=${offOk})\n${r.out.slice(-800)}`);
process.exit(ok && offOk ? 0 : 1);
