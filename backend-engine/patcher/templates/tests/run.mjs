// Runs the VibeGuard security regression suite. Usage: node vibeguard-tests/run.mjs [--tap]
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const major = Number(process.versions.node.split(".")[0]);
if (major < 20) {
  console.error(`VibeGuard tests need Node 20+ (you have ${process.versions.node}).`);
  process.exit(2);
}

const args = ["--import", pathToFileURL(path.join(here, "register.mjs")).href, "--test"];
if (process.argv.includes("--tap")) args.push("--test-reporter=tap");
args.push(path.join(here, "security.test.mjs"));

const r = spawnSync(process.execPath, args, {
  stdio: "inherit",
  env: { ...process.env, VG_APP_ROOT: path.resolve(here, "..") },
});
process.exit(r.status ?? 1);
