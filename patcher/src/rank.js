// Runs every AI in the chain alone on the demo app and shows which fixes the most.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "../../auditor/src/util.js";
import { fixProject } from "./fix-any.js";
import { buildChain, restAll } from "./chain.js";
import { loadKeys } from "./keys.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
loadEnv(path.join(root, ".env"));
await loadKeys();
const scores = [];
for (const p of buildChain()) {
  restAll();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "vg-rank-"));
  const started = Date.now();
  try {
    const r = await fixProject({ target: path.join(root, "demo-app"), out, config: { chain: [p] } });
    scores.push({ AI: p.name, fixed: r.fixed.length, left: r.left.length, seconds: Math.round((Date.now() - started) / 1000) });
  } catch (e) {
    scores.push({ AI: p.name, fixed: 0, left: e.message.slice(0, 80), seconds: 0 });
  }
  fs.rmSync(out, { recursive: true, force: true });
}
console.table(scores.sort((a, b) => b.fixed - a.fixed || a.seconds - b.seconds));
