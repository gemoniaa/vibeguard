// Clears generated demo output so you can start a fresh run. Never touches source code.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const data = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data");
for (const name of fs.existsSync(data) ? fs.readdirSync(data) : []) {
  if (name === ".gitkeep") continue;
  fs.rmSync(path.join(data, name), { recursive: true, force: true });
}
console.log("Cleared generated files in data/. Ready for a fresh demo.");
