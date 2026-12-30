// Copies the desktop app's screens here, so both look and read the same. Run after changing them:
//   node website/sync.mjs
import fs from "node:fs";

export const SCREENS = ["index.html", "simple.css", "simple.js", "friendly.js", "guard.js", "explain.js", "legal.js", "verdict.js", "checklist.js", "hardening.js", "howto.js"];

// The check engine the server runs: the same files the desktop app uses, in the same folders.
const root = new URL("..", import.meta.url);
function under(folder) {
  return fs.readdirSync(new URL(folder, root), { withFileTypes: true }).flatMap((e) => {
    if (["node_modules", ".next"].includes(e.name) || /^\.env(?!\.example$)/.test(e.name)) return [];
    return e.isDirectory() ? under(`${folder}${e.name}/`) : [`${folder}${e.name}`];
  });
}
export const engine = () => [
  ...under("auditor/src/"), ...under("auditor/rules/"), ...under("demo-app/"), "auditor/package.json", "patcher/package.json", ...under("patcher/src/"), ...under("patcher/templates/"), ...under("patcher/agents/"),
  "dashboard/package.json", "dashboard/history.js", "dashboard/public/package.json", "dashboard/public/explain.js", "dashboard/public/howto.js", "dashboard/public/checklist.js", "dashboard/public/hardening.js",
].sort();

export function screen(name) {
  const text = fs.readFileSync(new URL(`../dashboard/public/${name}`, import.meta.url), "utf8");
  if (name !== "index.html") return text;
  const app = '<script type="module" src="simple.js"></script>';
  if (!text.includes(app)) throw new Error("index.html has changed: simple.js line not found");
  return text.replace(app, `<script type="module" src="web.js"></script>\n  ${app}`);
}

if (process.argv[1]?.endsWith("sync.mjs")) {
  for (const name of SCREENS) fs.writeFileSync(new URL(name, import.meta.url), screen(name));
  fs.rmSync(new URL("engine", import.meta.url), { recursive: true, force: true });
  for (const name of engine()) {
    const to = new URL(`engine/${name}`, import.meta.url);
    fs.mkdirSync(new URL(".", to), { recursive: true });
    fs.copyFileSync(new URL(name, root), to);
  }
  console.log(`Copied ${SCREENS.length} screen files and the check engine to website/`);
}
