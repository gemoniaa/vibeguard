// Copies the desktop app's screens here, so both look and read the same. Run after changing them:
//   node website/sync.mjs
import fs from "node:fs";

export const SCREENS = ["index.html", "simple.css", "simple.js", "friendly.js", "guard.js", "explain.js", "legal.js", "verdict.js", "checklist.js", "hardening.js", "howto.js"];

export function screen(name) {
  const text = fs.readFileSync(new URL(`../dashboard/public/${name}`, import.meta.url), "utf8");
  if (name !== "index.html") return text;
  const app = '<script type="module" src="simple.js"></script>';
  if (!text.includes(app)) throw new Error("index.html has changed: simple.js line not found");
  return text.replace(app, `<script type="module" src="web.js"></script>\n  ${app}`);
}

if (process.argv[1]?.endsWith("sync.mjs")) {
  for (const name of SCREENS) fs.writeFileSync(new URL(name, import.meta.url), screen(name));
  console.log(`Copied ${SCREENS.length} files to website/`);
}
