// Installs Ollama from inside VibeGuard (Windows): download, check who signed it, install, start.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { ollamaHost } from "./local-ai.js";

const run = promisify(execFile);
export const INSTALLER_URL = "https://github.com/ollama/ollama/releases/latest/download/OllamaSetup.exe";
const appExe = () => path.join(process.env.LOCALAPPDATA || "", "Programs", "Ollama", "ollama app.exe");
export const ollamaInstalled = () => process.platform === "win32" && fs.existsSync(appExe());

const PARTS = 8;
const partFile = (dest, i) => `${dest}.part${i}`;
const sizeOfFile = (f) => (fs.existsSync(f) ? fs.statSync(f).size : 0);

/** One slice of the file. A connection that goes quiet is dropped and reopened where it stopped. */
async function fetchSlice(file, from, to, onBytes, { fetchImpl, signal, stallMs, tries }) {
  for (let failed = 0; sizeOfFile(file) < to - from + 1;) {
    const before = sizeOfFile(file);
    const quiet = new AbortController();
    let timer;
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => quiet.abort(), stallMs); };
    try {
      alive();
      const res = await fetchImpl(INSTALLER_URL, { headers: { range: `bytes=${from + before}-${to}` }, signal: signal ? AbortSignal.any([signal, quiet.signal]) : quiet.signal });
      if (res.status !== 206) throw new Error(`Could not download Ollama (${res.status}).`);
      const fd = fs.openSync(file, "a");
      try {
        for await (const chunk of res.body) { alive(); fs.writeSync(fd, chunk); onBytes(chunk.length); }
      } finally { fs.closeSync(fd); }
    } catch (e) {
      if (signal?.aborted) throw e;
    } finally { clearTimeout(timer); }
    failed = sizeOfFile(file) > before ? 0 : failed + 1;
    if (failed >= tries) throw new Error("The download keeps stopping. Check your internet, then press the button again.");
  }
}

/** Downloads in several connections at once. Pausing keeps the pieces, so it continues later. */
export async function downloadInstaller(dest, onProgress, { fetchImpl = fetch, signal, stallMs = 20000, tries = 5 } = {}) {
  const first = await fetchImpl(INSTALLER_URL, { headers: { range: "bytes=0-0" }, signal });
  const total = Number(first.headers.get("content-range")?.split("/")[1]);
  await first.body?.cancel?.();
  if (first.status !== 206 || !total) throw new Error(`Could not download Ollama (${first.status}). Check your internet connection.`);
  const count = Math.min(PARTS, total);
  const size = Math.ceil(total / count);
  const slices = Array.from({ length: count }, (_, i) => ({ file: partFile(dest, i), from: i * size, to: Math.min(total, (i + 1) * size) - 1 }));
  // pieces from an older Ollama version must not be mixed with a new one
  const stamp = `${dest}.size`;
  if (!fs.existsSync(stamp) || fs.readFileSync(stamp, "utf8") !== String(total)) { removeInstaller(dest); fs.writeFileSync(stamp, String(total)); }
  let got = slices.reduce((n, p) => n + sizeOfFile(p.file), 0), at = 0;
  const report = () => onProgress({ status: "Downloading Ollama", percent: Math.floor((got / total) * 100), completed: got, total });
  const onBytes = (n) => { got += n; if (Date.now() - at > 500) { at = Date.now(); report(); } };
  const stop = new AbortController(); // if one slice gives up, stop the others
  const both = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal;
  let cause = null; // the first real failure, not the ones we stopped because of it
  const results = await Promise.allSettled(slices.map((p) => fetchSlice(p.file, p.from, p.to, onBytes, { fetchImpl, signal: both, stallMs, tries }).catch((e) => { cause ||= e; stop.abort(); throw e; })));
  if (results.some((r) => r.status === "rejected")) throw cause;
  report();
  fs.rmSync(dest, { force: true });
  for (const p of slices) { fs.appendFileSync(dest, fs.readFileSync(p.file)); fs.rmSync(p.file); }
  fs.rmSync(stamp, { force: true });
}

const installerFile = () => path.join(os.tmpdir(), "vibeguard", "OllamaSetup.exe");
/** Cancel: remove what was downloaded. */
export function removeInstaller(file = installerFile()) {
  for (const f of [file, `${file}.size`, ...Array.from({ length: PARTS }, (_, i) => partFile(file, i))]) fs.rmSync(f, { force: true, maxRetries: 5, retryDelay: 200 });
}

export const trustedSigner = (status, subject) => status === "Valid" && /(^|, )O=Ollama Inc\.(,|$)/.test(subject);

/** Windows checks the signature; we only run a file that Ollama Inc. signed. */
export async function verifyInstaller(file, exec = run) {
  const script = "$s = Get-AuthenticodeSignature -LiteralPath $env:VG_FILE; \"$($s.Status)|$($s.SignerCertificate.Subject)\"";
  const { stdout } = await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { env: { ...process.env, VG_FILE: file }, timeout: 180000 });
  const [status, subject = ""] = stdout.trim().split("|");
  return trustedSigner(status, subject);
}

async function waitForOllama(seconds = 60) {
  for (let i = 0; i < seconds; i++) {
    try { if ((await fetch(`${ollamaHost()}/api/tags`, { signal: AbortSignal.timeout(1000) })).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("Ollama is installed but did not start. Open Ollama from the Start menu, then press Check again.");
}

export async function installOllama(onProgress, { signal } = {}) {
  if (process.platform !== "win32") throw new Error("Automatic install works on Windows only.");
  if (!ollamaInstalled()) {
    const file = installerFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file)) await downloadInstaller(file, onProgress, { signal });
    onProgress({ status: "Checking that the file really comes from Ollama", percent: null });
    if (!(await verifyInstaller(file))) {
      fs.rmSync(file, { force: true });
      throw new Error("The downloaded file is not signed by Ollama, so it was deleted and not installed.");
    }
    onProgress({ status: "Installing Ollama. This can take a few minutes", percent: null });
    await run(file, ["/SP-", "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"], { timeout: 900000 });
    fs.rmSync(file, { force: true });
  }
  onProgress({ status: "Starting Ollama", percent: null });
  if (ollamaInstalled()) spawn(appExe(), [], { detached: true, stdio: "ignore" }).unref();
  await waitForOllama();
}
