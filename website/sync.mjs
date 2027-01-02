// Puts the desktop app's screens and check engine here, so both look and work the same.
//   npm run build:web        builds the screens (ui/) and copies everything
//   node website/sync.mjs --old   goes back to the earlier screens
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

/** The built page, made ready for the website: files live in app/, and web.js loads before the app. */
export function page(html) {
  const app = '<script type="module" crossorigin';
  if (!html.includes(app)) throw new Error("The built page has changed: app script not found");
  return html.replace(/(src|href)="\.\//g, '$1="./app/').replace(app, `<script type="module" src="./web.js"></script>\n    ${app}`);
}

function screens(old) {
  const here = (name) => new URL(name, import.meta.url);
  if (old) {
    fs.rmSync(here("app"), { recursive: true, force: true });
    for (const name of SCREENS) fs.writeFileSync(here(name), screen(name));
    return "the earlier screens";
  }
  const dist = new URL("ui/dist/", root);
  if (!fs.existsSync(new URL("index.html", dist))) throw new Error("Build the screens first: npm run build:web");
  fs.rmSync(here("app"), { recursive: true, force: true });
  fs.cpSync(dist, here("app"), { recursive: true, filter: (from) => !from.endsWith("index.html") });
  for (const name of SCREENS) fs.rmSync(here(name), { force: true });
  fs.writeFileSync(here("index.html"), page(fs.readFileSync(new URL("index.html", dist), "utf8")));
  return "the new screens";
}

if (process.argv[1]?.endsWith("sync.mjs")) {
  const copied = screens(process.argv.includes("--old"));
  fs.rmSync(new URL("engine", import.meta.url), { recursive: true, force: true });
  for (const name of engine()) {
    const to = new URL(`engine/${name}`, import.meta.url);
    fs.mkdirSync(new URL(".", to), { recursive: true });
    fs.copyFileSync(new URL(name, root), to);
  }
  console.log(`Copied ${copied} and the check engine to website/`);
}
