// The only things the page may ask the desktop app to do.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("vibeguard", {
  pickFolder: () => ipcRenderer.invoke("pick-folder"),
  guardState: () => ipcRenderer.invoke("guard-state"),
  setGuard: (folder) => ipcRenderer.invoke("guard-set", folder),
  onOpenFolder: (fn) => ipcRenderer.on("open-folder", (_, folder) => fn(folder)),
});
