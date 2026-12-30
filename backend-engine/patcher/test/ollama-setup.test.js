import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { downloadInstaller, trustedSigner, verifyInstaller } from "../src/ollama-setup.js";

const reply = (status, bytes, headers) => async () => ({ status, ok: status < 300, headers: new Headers(headers), body: [Buffer.from(bytes)] });

test("only a valid Ollama Inc. signature is accepted", async () => {
  assert.equal(trustedSigner("Valid", "CN=Ollama Inc., O=Ollama Inc., L=Toronto"), true);
  assert.equal(trustedSigner("NotSigned", ""), false);
  assert.equal(trustedSigner("Valid", "CN=Ollama Inc., O=Someone Else"), false);
  assert.equal(await verifyInstaller("x.exe", async () => ({ stdout: "HashMismatch|O=Ollama Inc.\r\n" })), false);
});

// a server that answers range requests; "cut" makes each reply stop after that many bytes
const server = (text, cut = Infinity) => async (url, { headers }) => {
  const [, from, to] = headers.range.match(/bytes=(\d+)-(\d+)/).map(Number);
  const bytes = Buffer.from(text).subarray(from, to + 1).subarray(0, cut);
  return { status: 206, headers: new Headers({ "content-range": `bytes ${from}-${to}/${text.length}` }), body: [bytes] };
};
const temp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "vg-")), "setup.exe");
const text = "abcdefghijklmnopqrstuvwxyz0123456789";

test("the pieces are put back together in order, even when connections break", async () => {
  const dest = temp();
  await downloadInstaller(dest, () => {}, { fetchImpl: server(text, 2) });
  assert.equal(fs.readFileSync(dest, "utf8"), text);
});

test("a download that gives up keeps its pieces and continues later", async () => {
  const dest = temp();
  let calls = 0;
  const flaky = async (url, opts) => { if (++calls > 5) throw new Error("offline"); return server(text, 2)(url, opts); };
  await assert.rejects(downloadInstaller(dest, () => {}, { fetchImpl: flaky, tries: 2 }), /keeps stopping/);
  assert.equal(fs.existsSync(dest), false);
  assert.ok(fs.existsSync(`${dest}.part0`));
  await downloadInstaller(dest, () => {}, { fetchImpl: server(text) });
  assert.equal(fs.readFileSync(dest, "utf8"), text);
});
