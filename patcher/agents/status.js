import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { allStatus } from "./index.js";

// tiny .env loader (no dependency)
const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env");
if (fs.existsSync(envFile)) for (const l of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
  const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
console.log("\nVibeGuard agents\n");
for (const r of await allStatus()) console.log(`  ${r.ok ? "ON " : "OFF"}  ${r.name.padEnd(9)} ${r.message}`);
console.log("\nUse one:  node src/index.js --target ../demo-app --agent <name>\n");
