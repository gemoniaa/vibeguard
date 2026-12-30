// Reads this computer's processor, graphics card, memory and free disk, then suggests a local model.
// Nothing here is sent anywhere.
import fs from "node:fs";
import os from "node:os";
import { execFile } from "node:child_process";

const GB = 1024 ** 3;
export const MODELS = [
  { name: "qwen2.5-coder:3b", sizeGb: 1.9, note: "Small and light. It fixes fewer problems." },
  { name: "qwen2.5-coder:7b", sizeGb: 4.7, note: "Good balance of quality and speed." },
  { name: "qwen2.5-coder:14b", sizeGb: 9.0, note: "Better fixes. Needs a stronger computer." },
];

const run = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 8000, windowsHide: true }, (error, stdout) => resolve(error ? "" : String(stdout)));
});

/** "NVIDIA GeForce RTX 4060, 8188" lines from nvidia-smi. */
export function parseNvidia(text) {
  const cards = text.split(/\r?\n/).map((l) => l.match(/^(.+?),\s*(\d+)/)).filter(Boolean)
    .map((m) => ({ name: m[1].trim(), vramGb: Math.round(Number(m[2]) / 1024) }));
  return cards.sort((a, b) => b.vramGb - a.vramGb)[0] || null;
}

async function graphics() {
  const nvidia = parseNvidia(await run("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"]));
  if (nvidia) return nvidia;
  if (process.platform === "darwin" && process.arch === "arm64") return { name: "Apple graphics (shares memory)", vramGb: 0 };
  // Windows cannot report the memory of other cards reliably, so only the name is read.
  const out = process.platform === "win32"
    ? await run("powershell", ["-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController).Name"])
    : (await run("lspci", [])).split("\n").filter((l) => /VGA|3D controller/.test(l)).map((l) => l.split(": ").pop()).join("\n");
  const name = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join(", ");
  return name ? { name, vramGb: 0 } : null;
}

export async function readSpecs() {
  let diskGb = null;
  try {
    const dir = process.env.OLLAMA_MODELS && fs.existsSync(process.env.OLLAMA_MODELS) ? process.env.OLLAMA_MODELS : os.homedir();
    const s = fs.statfsSync(dir);
    diskGb = Math.floor((s.bavail * s.bsize) / GB);
  } catch { /* unknown disk space */ }
  return {
    cpu: os.cpus()[0]?.model.trim() || "Unknown processor",
    cores: os.cpus().length,
    // an "8 GB" laptop reports a little less, so round
    ramGb: Math.round(os.totalmem() / GB),
    gpu: await graphics(),
    diskGb,
  };
}

/** The model to download, or null with the reason. */
export function recommend({ ramGb, cores, gpu, diskGb }) {
  const vram = gpu?.vramGb || 0;
  if (ramGb < 8) return { model: null, reason: "This computer has less than 8 GB of memory, so local mode would be very slow. Use Google Gemini." };
  let tier = ramGb >= 32 || (vram >= 10 && ramGb >= 16) ? 2 : ramGb >= 16 || vram >= 6 ? 1 : 0;
  // Without a strong graphics card the processor does the work.
  if (vram < 6 && cores < 8 && tier > 0) tier -= 1;
  if (diskGb !== null) while (tier >= 0 && diskGb < MODELS[tier].sizeGb + 3) tier -= 1;
  if (tier < 0) return { model: null, reason: "There is not enough free disk space. Free at least 5 GB, or use Google Gemini." };
  return { model: MODELS[tier], reason: vram >= 6 ? "Your graphics card will speed it up." : "It will run on your processor, so expect it to be slower." };
}
