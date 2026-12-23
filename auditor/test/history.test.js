import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { scanHistory } from "../src/scanners/history.js";
import { checkLiveHeaders } from "../src/passive/headers.js";

test("finds a key that was deleted from the code", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vg-hist-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const git = (...a) => execFileSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a]);
  const key = "ghp_" + "a1".repeat(18); // built here so no real-looking key sits in this file
  const save = (text, msg) => { fs.writeFileSync(path.join(root, "a.js"), text); git("add", "."); git("commit", "-qm", msg); };
  git("init", "-q");
  save(`const k = "${key}";\n`, "add");
  assert.deepStrictEqual(scanHistory(root).findings, []); // still in code: normal check reports it
  save("const k = process.env.K;\n", "remove");
  const r = scanHistory(root);
  assert.deepStrictEqual(r.findings.map((f) => [f.rule, f.file]), [["HIST-001", "a.js"]]);
  assert.ok(!JSON.stringify(r).includes(key));
});

const reply = (status, headers = {}) => ({ status, headers: new Headers(headers) });

test("live check: http without redirect and bad certificate", async () => {
  const open = await checkLiveHeaders("https://x.test", async () => reply(200));
  assert.ok(open.some((f) => f.rule === "LIVE-003"));
  const moved = await checkLiveHeaders("https://x.test", async (u) => u.startsWith("http:") ? reply(301, { location: "https://x.test" }) : reply(200));
  assert.ok(!moved.some((f) => f.rule === "LIVE-003"));
  const bad = await checkLiveHeaders("https://x.test", async () => { throw Object.assign(new Error("x"), { cause: { code: "CERT_HAS_EXPIRED" } }); });
  assert.deepStrictEqual(bad.map((f) => f.rule), ["LIVE-004"]);
});
