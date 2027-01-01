// Fix a folder on this computer. The AI works on a copy; only then are changed files copied back,
// after a backup of each one, so "Undo" can put them back.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "../../auditor/src/util.js";
import { fixProject, aiConfig } from "./fix-any.js";
import { localStatus } from "./local-ai.js";

const SKIP = new Set(["node_modules", ".git", ".next", "dist", "build", "venv", ".venv", "__pycache__", "vendor"]);
const hash = (p) => (fs.existsSync(p) ? crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex") : null);

function list(dir, rel = "", out = []) {
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const p = path.posix.join(rel, e.name);
    if (SKIP.has(e.name) || /^\.env(?!\.example)/.test(e.name)) continue;
    if (e.isDirectory()) list(dir, p, out);
    else if (e.isFile()) out.push(p);
  }
  return out;
}

export async function fixFolder({ target, data, config, fetchImpl, log = () => {} }) {
  const src = path.resolve(target);
  if (config.provider === "ollama") {
    // the model asked for may not be downloaded yet: use one that is
    const local = await localStatus(fetchImpl);
    if (!local.ok) throw new Error(local.message);
    config = { ...config, model: local.model };
    log(`STEP Using ${local.model} on your computer`);
  }
  const work = path.join(data, "folder-work");
  const before = new Map(list(src).map((p) => [p, hash(path.join(src, p))]));
  const result = await fixProject({ target: src, out: work, config, fetchImpl, log });

  const id = String(Date.now());
  const backup = path.join(data, "backups", id);
  const changes = [], notes = [...result.notes];
  for (const p of list(work)) {
    const from = path.join(work, p), to = path.join(src, p);
    if (hash(from) === (before.get(p) ?? null)) continue;
    // never write over something the person changed while the AI was working
    if (hash(to) !== (before.get(p) ?? null)) { notes.push(`${p}: you changed it during the fix, so it was left alone.`); continue; }
    const existed = before.has(p);
    let next = fs.readFileSync(from);
    if (existed && fs.readFileSync(to).includes("\r\n")) next = Buffer.from(next.toString("utf8").replace(/\r?\n/g, "\r\n"));
    changes.push({ file: p, existed, next, after: crypto.createHash("sha256").update(next).digest("hex") });
  }
  if (changes.length) {
    // every backup is written before the first file is touched
    for (const c of changes.filter((c) => c.existed)) {
      const keep = path.join(backup, "files", c.file);
      fs.mkdirSync(path.dirname(keep), { recursive: true });
      fs.copyFileSync(path.join(src, c.file), keep);
    }
    fs.mkdirSync(backup, { recursive: true });
    fs.writeFileSync(path.join(backup, "manifest.json"), JSON.stringify({ folder: src, files: changes.map(({ file, existed, after }) => ({ file, existed, after })) }, null, 2));
    for (const c of changes) {
      fs.mkdirSync(path.dirname(path.join(src, c.file)), { recursive: true });
      fs.writeFileSync(path.join(src, c.file), c.next);
    }
  }
  fs.rmSync(work, { recursive: true, force: true });
  return { changed: changes.map((c) => c.file), left: result.left.length, notes, limit: result.limit };
}

/** The newest backup made for this folder, or null. */
export function lastBackup(data, folder) {
  const root = path.join(data, "backups");
  if (!fs.existsSync(root)) return null;
  for (const id of fs.readdirSync(root).sort().reverse()) {
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(root, id, "manifest.json"), "utf8"));
      if (manifest.folder === path.resolve(folder)) return { dir: path.join(root, id), ...manifest };
    } catch { /* an unfinished backup is ignored */ }
  }
  return null;
}

/** Put the old files back. A file edited after the fix is kept as it is. */
export function undoFolder(data, folder) {
  const last = lastBackup(data, folder);
  if (!last) throw new Error("There is nothing to undo for this folder");
  const restored = [], kept = [];
  for (const f of last.files) {
    const to = path.join(last.folder, f.file);
    if (hash(to) !== f.after) { kept.push(f.file); continue; }
    if (f.existed) fs.copyFileSync(path.join(last.dir, "files", f.file), to);
    else fs.rmSync(to);
    restored.push(f.file);
  }
  // the backup stays while some file still has its old copy only there
  if (!kept.length) fs.rmSync(last.dir, { recursive: true, force: true });
  return { restored, kept };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  loadEnv(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env"));
  const arg = (n) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : null);
  try {
    const r = await fixFolder({ target: arg("target"), data: arg("data"), config: aiConfig(arg("agent")), log: console.log });
    console.log(`RESULT ${JSON.stringify(r)}`);
  } catch (e) {
    console.log(`Stopped: ${e.message}`);
    process.exit(1);
  }
}
