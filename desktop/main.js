// VibeGuard desktop: a window around the existing dashboard. No scanning logic lives here.
import { app, BrowserWindow, dialog, shell } from "electron";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

// the installed app carries a copy of the engine beside it; in development it is the project folder
const root = app.isPackaged ? path.join(process.resourcesPath, "engine") : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let server = null;
let win = null;

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer().once("error", reject);
  s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

async function startServer() {
  const port = await freePort();
  // Electron contains Node, so the dashboard and its scans run without a second window
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1", DASHBOARD_PORT: String(port) };
  if (app.isPackaged) env.VIBEGUARD_DATA = path.join(app.getPath("userData"), "data");
  server = spawn(process.execPath, [path.join(root, "dashboard", "server.js")], { env });
  let errors = "";
  server.stderr.on("data", (d) => (errors = (errors + d).slice(-1500)));
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The VibeGuard engine did not start in time.")), 20000);
    server.stdout.on("data", (d) => { if (String(d).includes("running")) { clearTimeout(timer); resolve(); } });
    server.once("exit", () => { clearTimeout(timer); reject(new Error(errors || "The VibeGuard engine stopped.")); });
  });
  return `http://127.0.0.1:${port}`;
}

async function open() {
  const url = await startServer();
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 600, title: "VibeGuard", backgroundColor: "#070a0c", autoHideMenuBar: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, spellcheck: false }, // spellcheck would download dictionaries
  });
  // the window only ever shows VibeGuard; other links open in the normal browser
  const outside = (target) => { if (target.startsWith("https://")) shell.openExternal(target); };
  win.webContents.setWindowOpenHandler(({ url: target }) => { outside(target); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, target) => { if (!target.startsWith(`${url}/`)) { e.preventDefault(); outside(target); } });
  await win.loadURL(url);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(open).catch((e) => { dialog.showErrorBox("VibeGuard could not start", e.message); app.quit(); });
  app.on("window-all-closed", () => app.quit());
  app.on("quit", () => server?.kill());
}
