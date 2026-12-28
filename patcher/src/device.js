// One random id per computer, so several accounts on it share one free limit. It says nothing about the person.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function deviceId(env = process.env) {
  const file = path.join(env.VIBEGUARD_HOME || path.join(os.homedir(), ".vibeguard"), "device-id");
  try { return fs.readFileSync(file, "utf8").trim(); } catch { /* first use on this computer */ }
  const id = crypto.randomUUID();
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, id); } catch { /* then the network limit still applies */ }
  return id;
}
