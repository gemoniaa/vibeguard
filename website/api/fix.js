// "Fix my app" on the website. Sends progress as it goes, like the desktop app.
import "@octokit/rest"; // named here so that the fixer, a separate program, has it on the server
import "zod";
import { Problem, readBody, send, passOf, vault, connection, github, aiKeys } from "../lib/server.js";
import { fix, fixSample } from "../lib/engine.js";

const REPO = /^(?!\.)[\w.-]{1,100}\/(?!\.\.?$)[\w.-]{1,100}$/;
const DEVICE = /^[\w-]{8,80}$/;

export default async function handler(req, res) {
  let job;
  try {
    const jwt = passOf(req);
    const body = await readBody(req);
    if (body.mode === "demo") {
      await vault(jwt, "GET"); // signed-in people only
      job = fixSample;
    } else {
      if (body.mode !== "repo" || !REPO.test(body.repo || "")) throw new Problem("Choose a project first.");
      const { token } = await connection(jwt);
      const info = await github(token, `/repos/${body.repo}`);
      if (!info.permissions?.push) throw new Problem("You can only fix projects you are allowed to change.", 403);
      if (info.size > 300_000) throw new Problem("This project is too big to fix on the website. Use the desktop app for it.", 413);
      const device = DEVICE.test(body.device || "") ? body.device : "website";
      const keys = aiKeys(body.keys);
      job = ({ emit }) => fix({ repo: info.full_name, token, jwt, device, keys, emit });
    }
  } catch (e) {
    return send(res, e.status || 500, { error: e.status ? e.message : "Something went wrong. Please try again." });
  }

  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
  const emit = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  // a quiet connection gets cut by some networks and VPNs while the AI is thinking
  const alive = setInterval(() => res.write(": still working\n\n"), 5000);
  try {
    await job({ emit });
    emit({ type: "end", ok: true });
  } catch (e) {
    emit({ type: "error", message: e.status ? e.message : "The AI could not finish the fix. Please try again." });
    emit({ type: "end", ok: false });
  }
  clearInterval(alive);
  res.end();
}
