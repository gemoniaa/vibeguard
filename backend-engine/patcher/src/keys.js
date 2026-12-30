// AI keys typed into the app, kept in the user's own folder (encrypted on Windows).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { protect, unprotect } from "./github-auth.js";

export const KEY_NAMES = ["GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY"];
export const CONFIG_NAMES = [...KEY_NAMES, "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ZONE_ID"];
const file = () => path.join(process.env.VIBEGUARD_HOME || path.join(os.homedir(), ".vibeguard"), "keys.json");
const read = () => { try { return JSON.parse(fs.readFileSync(file(), "utf8")); } catch { return {}; } };
export const hasKey = (n, env = process.env) => !!env[n] && !env[n].startsWith("your-");

export async function loadKeys(env = process.env) {
  for (const [name, saved] of Object.entries(read())) {
    if (!CONFIG_NAMES.includes(name)) continue;
    try { env[name] = await unprotect(saved); } catch { /* typed again in the app */ }
  }
}

export async function saveKey(name, value, env = process.env) {
  if (!CONFIG_NAMES.includes(name)) throw new Error("Unknown key");
  if (!/^[\w.\-]{10,300}$/.test(value)) throw new Error("That does not look like a key. Copy the whole key and paste it again.");
  const all = read();
  all[name] = await protect(value);
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(all), { mode: 0o600 });
  env[name] = value;
}

export function deleteKey(name, env = process.env) {
  if (!CONFIG_NAMES.includes(name)) throw new Error("Unknown key");
  const all = read();
  delete all[name];
  if (Object.keys(all).length) {
    fs.writeFileSync(file(), JSON.stringify(all), { mode: 0o600 });
  } else {
    fs.rmSync(file(), { force: true });
  }
  delete env[name];
}

export function clearKeys(env = process.env) {
  fs.rmSync(file(), { force: true });
  for (const name of CONFIG_NAMES) delete env[name];
}
