// Connect, list and disconnect GitHub for the website. Same sign-in by code as the desktop app.
import { Problem, readBody, send, passOf, vault, github } from "../lib/server.js";

const CLIENT_ID = "Ov23liXMkrKTNbEMMt3t"; // the app's public client ID

async function post(url, body) {
  const res = await fetch(url, { method: "POST", headers: { accept: "application/json", "content-type": "application/json", "user-agent": "vibeguard" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Problem("GitHub did not accept the sign-in. Please try again.", 502);
  return res.json();
}

/** Saves the new connection with the account. One GitHub belongs to one account. */
async function save(jwt, token, move) {
  const user = (await github(token, "/user")).login;
  const answer = await vault(jwt, "PUT", { token, move });
  return answer.conflict ? { conflict: user, token } : { user };
}

const ACTIONS = {
  async status(jwt) {
    const { link } = await vault(jwt, "GET");
    if (!link) return { user: null };
    try { return { user: (await github(link.token, "/user")).login }; }
    catch (e) { if (e.status === 409) return { user: null, ended: true }; return { user: link.login }; }
  },
  async repos(jwt) {
    const { link } = await vault(jwt, "GET");
    if (!link) throw new Problem("Connect GitHub first.", 409);
    const all = [];
    for (let page = 1; page <= 5; page++) {
      const list = await github(link.token, `/user/repos?per_page=100&sort=pushed&page=${page}`);
      all.push(...list);
      if (list.length < 100) break;
    }
    return { repos: all.filter((r) => r.permissions?.push && !r.archived).map((r) => r.full_name) };
  },
  async start() {
    const d = await post("https://github.com/login/device/code", { client_id: CLIENT_ID, scope: "repo workflow" });
    if (!d.device_code) throw new Problem("GitHub did not give a sign-in code. Please try again.", 502);
    return { deviceCode: d.device_code, userCode: d.user_code, url: d.verification_uri, interval: d.interval || 5 };
  },
  async poll(jwt, { deviceCode }) {
    const d = await post("https://github.com/login/oauth/access_token", { client_id: CLIENT_ID, device_code: String(deviceCode), grant_type: "urn:ietf:params:oauth:grant-type:device_code" });
    if (d.access_token) return save(jwt, d.access_token, false);
    if (d.error === "authorization_pending") return { pending: true };
    if (d.error === "slow_down") return { pending: true, slower: true };
    throw new Problem(d.error === "access_denied" ? "Sign-in was cancelled on GitHub." : "The sign-in code expired. Please try again.");
  },
  // the pass GitHub gave at a one-click sign-in
  save: (jwt, { token }) => save(jwt, String(token), false),
  // only after the person says yes; they just signed in to this GitHub themselves
  move: (jwt, { token }) => save(jwt, String(token), true),
  async disconnect(jwt) { await vault(jwt, "DELETE"); return {}; },
};

export default async function handler(req, res) {
  try {
    const jwt = passOf(req);
    const body = await readBody(req);
    if (!Object.hasOwn(ACTIONS, body.action)) throw new Problem("Not allowed.");
    await vault(jwt, "GET"); // a real signed-in person, also for the steps that only talk to GitHub
    send(res, 200, await ACTIONS[body.action](jwt, body));
  } catch (e) {
    send(res, e.status || 500, { error: e.status ? e.message : "Something went wrong. Please try again." });
  }
}
