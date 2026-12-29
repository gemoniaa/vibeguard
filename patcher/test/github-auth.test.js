import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startLogin, pollLogin, listRepos, createSession, loadLogin } from "../src/github-auth.js";

const reply = (json) => async () => ({ ok: true, status: 200, json: async () => json });

test("sign-in waits for the person, then returns a token", async () => {
  const s = await startLogin("id", reply({ device_code: "d", user_code: "AB-12", verification_uri: "https://github.com/login/device" }));
  assert.equal(s.userCode, "AB-12");
  assert.deepEqual(await pollLogin("id", "d", reply({ error: "authorization_pending" })), { pending: true });
  assert.deepEqual(await pollLogin("id", "d", reply({ access_token: "t" })), { token: "t" });
  await assert.rejects(pollLogin("id", "d", reply({ error: "access_denied" })), /cancelled/);
});

test("only projects the person can change are listed", async () => {
  const list = [{ full_name: "me/a", permissions: { push: true } }, { full_name: "other/b", permissions: { push: false } }];
  assert.deepEqual(await listRepos("t", reply(list)), ["me/a"]);
});

test("sign-in stays after a restart, until Sign out", { skip: process.platform === "win32" }, async () => {
  process.env.VIBEGUARD_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "vg-"));
  let offline = false;
  const github = async (url) => {
    if (offline) throw new Error("offline");
    const json = url.endsWith("/device/code") ? { device_code: "d", user_code: "AB-12", verification_uri: "u", interval: 0.01 }
      : url.endsWith("/access_token") ? { access_token: "t" } : { login: "me" };
    return { ok: true, status: 200, json: async () => json };
  };
  const env = { GITHUB_TOKEN: "old-key-from-dotenv" };
  assert.equal((await (await createSession({ fetchImpl: github, env: { ...env } })).status()).user, null);
  const first = await createSession({ fetchImpl: github, env });
  await first.login();
  assert.equal((await first.status()).pending.userCode, "AB-12"); // a reload still shows the code
  await new Promise((r) => setTimeout(r, 100));
  assert.equal((await first.status()).user, "me");

  offline = true;
  assert.equal((await (await createSession({ fetchImpl: github, env: {} })).status()).user, "me");

  offline = false;
  first.logout();
  assert.deepEqual(await loadLogin(), { signedOut: true });
  const env2 = { GITHUB_TOKEN: "from-dotenv" };
  await createSession({ fetchImpl: github, env: env2 });
  assert.equal(env2.GITHUB_TOKEN, undefined);
});

test("an ended GitHub sign-in is forgotten quietly and not brought back by the account", async () => {
  process.env.VIBEGUARD_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "gh-ended-"));
  const gone = async () => ({ ok: false, status: 401, json: async () => ({}) });
  const env = {};
  const session = await createSession({ fetchImpl: gone, env });
  await session.adopt("old-one", "me");
  const state = await session.status();
  assert.deepEqual([state.user, state.error, state.ended], [null, "", true]);
  await session.adopt("old-one", "me");
  assert.equal(env.GITHUB_TOKEN, undefined);
  await session.adopt("new-one", "me");
  assert.equal(env.GITHUB_TOKEN, "new-one");
});
