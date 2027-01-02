// VibeGuard desktop: a window around the existing dashboard. No scanning logic lives here.
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, Notification, shell, Tray } from "electron";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// the installed app carries a copy of the engine beside it; in development it is the project folder
const root = app.isPackaged ? path.join(process.resourcesPath, "engine") : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let server = null;
let win = null;
const here = path.dirname(fileURLToPath(import.meta.url));
const icon = path.join(here, "assets", "icon.png");

// ---------- Live Guard ----------
let guard = null, guarded = "", tray = null, quitting = false, told = false;
const guardFile = () => path.join(app.getPath("userData"), "guard.json");

function show() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function note(title, body, onClick) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon });
  if (onClick) n.on("click", onClick);
  n.show();
}

function trayMenu() {
  if (!guarded) { tray?.destroy(); tray = null; return; }
  tray ??= new Tray(icon);
  tray.setToolTip(`VibeGuard is watching ${path.basename(guarded)}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `Watching: ${path.basename(guarded)}`, enabled: false },
    { label: "Open VibeGuard", click: show },
    { label: "Stop watching", click: () => setGuard("") },
    { label: "Quit", click: () => { quitting = true; app.quit(); } },
  ]));
  tray.removeAllListeners("click");
  tray.on("click", show);
}

async function setGuard(folder) {
  guard?.stop();
  guard = null;
  guarded = "";
  if (folder) {
    const { watchFolder } = await import(pathToFileURL(path.join(root, "patcher", "src", "live-guard.js")).href);
    guard = watchFolder(folder, (found) => {
      const f = found[0];
      note(`VibeGuard: problem in ${f.file}`, `${f.title} (line ${f.line})${found.length > 1 ? ` and ${found.length - 1} more` : ""}. Click to check.`,
        () => { show(); win?.webContents.send("open-folder", folder); });
    });
    guarded = folder;
  }
  fs.writeFileSync(guardFile(), JSON.stringify({ folder: guarded }));
  trayMenu();
  return guarded;
}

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
  nativeTheme.themeSource = "dark"; // so the Windows title bar matches the screens
  const url = await startServer();
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 600, title: "VibeGuard", icon, backgroundColor: "#0c0d0b", autoHideMenuBar: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, spellcheck: false, preload: path.join(here, "preload.cjs") }, // spellcheck would download dictionaries
  });
  // the window only ever shows VibeGuard; other links open in the normal browser
  const outside = (target) => { if (target.startsWith("https://")) shell.openExternal(target); };
  win.webContents.setWindowOpenHandler(({ url: target }) => { outside(target); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, target) => { if (!target.startsWith(`${url}/`)) { e.preventDefault(); outside(target); } });
  ipcMain.handle("pick-folder", async (e) => {
    if (!e.senderFrame.url.startsWith(`${url}/`)) return "";
    const picked = await dialog.showOpenDialog(win, { title: "Choose your project folder", properties: ["openDirectory"] });
    return picked.canceled ? "" : picked.filePaths[0];
  });
  const ours = (e) => e.senderFrame.url.startsWith(`${url}/`);
  ipcMain.handle("guard-state", (e) => (ours(e) ? guarded : ""));
  ipcMain.handle("guard-set", (e, folder) => (ours(e) ? setGuard(typeof folder === "string" ? folder : "") : ""));
  // while it is watching, closing the window keeps VibeGuard running near the clock
  win.on("close", (e) => {
    if (quitting || !guarded) return;
    e.preventDefault();
    win.hide();
    if (!told) note("VibeGuard is still watching", "It is near the clock. Right-click its icon to quit.");
    told = true;
  });
  await win.loadURL(url);
  // carry on watching the folder chosen last time
  try {
    const { folder } = JSON.parse(fs.readFileSync(guardFile(), "utf8"));
    if (folder && fs.existsSync(folder)) await setGuard(folder);
  } catch { /* nothing was being watched */ }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId("app.vibeguard.desktop"); // Windows needs this to show notifications
  app.on("second-instance", show);
  app.on("before-quit", () => { quitting = true; });
  app.whenReady().then(open).catch((e) => { dialog.showErrorBox("VibeGuard could not start", e.message); app.quit(); });
  app.on("window-all-closed", () => app.quit());
  app.on("quit", () => { guard?.stop(); server?.kill(); });
}
