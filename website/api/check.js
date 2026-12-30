// "Check my app" on the website. Sends progress as it goes, like the desktop app.
import { Problem, readBody, send, passOf, vault, connection, github } from "../lib/server.js";
import { check } from "../lib/engine.js";

const REPO = /^(?!\.)[\w.-]{1,100}\/(?!\.\.?$)[\w.-]{1,100}$/;
const MAX_KB = 300_000;

export default async function handler(req, res) {
  let job;
  try {
    const jwt = passOf(req);
    const body = await readBody(req);
    if (body.mode === "demo") {
      await vault(jwt, "GET"); // signed-in people only
      job = { repo: null };
    } else {
      if (body.mode !== "repo" || !REPO.test(body.repo || "")) throw new Problem("Choose a project first.");
      const { token } = await connection(jwt);
      const info = await github(token, `/repos/${body.repo}`);
      if (!info.permissions?.push) throw new Problem("You can only check projects you are allowed to change.", 403);
      if (info.size > MAX_KB) throw new Problem("This project is too big to check on the website. Use the desktop app for it.", 413);
      job = { repo: info.full_name, token };
    }
    job.last = body.last;
    job.marks = body.marks;
  } catch (e) {
    return send(res, e.status || 500, { error: e.status ? e.message : "Something went wrong. Please try again." });
  }

  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
  const emit = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  // a quiet connection gets cut by some networks and VPNs while the AI is thinking
  const alive = setInterval(() => res.write(": still working\n\n"), 5000);
  try {
    const { report, extra } = await check({ ...job, onLine: (line) => /^(PROGRESS|STEP) /.test(line) && emit({ type: "log", line }) });
    emit({ type: "report", report, extra });
    emit({ type: "end", ok: true });
  } catch (e) {
    emit({ type: "error", message: e.status ? e.message : "The check could not finish. Please try again." });
    emit({ type: "end", ok: false });
  }
  clearInterval(alive);
  res.end();
}
