// Accept a fix, undo it and Always protect on the website: the desktop app's own code.
import { Problem, readBody, send, passOf, connection, github, aiKeys } from "../lib/server.js";
import * as protect from "../engine/patcher/src/protect.js";

const REPO = /^(?!\.)[\w.-]{1,100}\/(?!\.\.?$)[\w.-]{1,100}$/;

async function projects(token) {
  const all = [];
  for (let page = 1; page <= 5; page++) {
    const list = await github(token, `/user/repos?per_page=100&sort=pushed&page=${page}`);
    all.push(...list);
    if (list.length < 100) break;
  }
  return all.filter((r) => r.permissions?.push && !r.archived).map((r) => r.full_name);
}

const ACTIONS = {
  list: async (octokit, repo, body, token) => protect.protectedList(octokit, await projects(token)),
  fixes: (octokit, repo) => protect.watchFix(octokit, repo),
  accept: (octokit, repo, body) => protect.acceptFix(octokit, repo, { number: Number(body.number), sha: String(body.sha), untested: body.untested === true }),
  undo: (octokit, repo, body) => protect.undoFix(octokit, repo, Number(body.number)),
  cancel: (octokit, repo, body) => protect.cancelFix(octokit, repo, Number(body.number)),
  retest: (octokit, repo, body) => protect.retestFix(octokit, repo, Number(body.number)),
  protect: (octokit, repo, body) => protect.setProtection(octokit, repo, { on: body.on === true, auto: body.auto === true, keys: aiKeys(body.keys) }),
};

export default async function handler(req, res) {
  try {
    const jwt = passOf(req);
    const body = await readBody(req);
    if (!Object.hasOwn(ACTIONS, body.action)) throw new Problem("Not allowed.");
    if (body.action !== "list" && !REPO.test(body.repo || "")) throw new Problem("Choose a project first.");
    const { token } = await connection(jwt);
    const answer = await ACTIONS[body.action](await protect.client(token), body.repo, body, token);
    send(res, 200, answer || { ok: true });
  } catch (e) {
    // GitHub's own errors carry long technical text; ours are written for people
    const technical = !(e instanceof Problem) && e.status;
    send(res, e instanceof Problem ? e.status : 400, { error: technical ? "GitHub did not answer. Please try again in a minute." : e.message });
  }
}
