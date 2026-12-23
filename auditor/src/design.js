import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { QUESTIONS, DESIGN_FILE } from "./scanners/design.js";

const i = process.argv.indexOf("--target");
const target = path.resolve(i > -1 ? process.argv[i + 1] : "demo-app");
if (!fs.existsSync(target)) { console.error(`Folder not found: ${target}`); process.exit(1); }

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false });
const lines = rl[Symbol.asyncIterator]();
const answers = {};
for (const q of QUESTIONS) {
  let a;
  do {
    process.stdout.write(`${q.ask} (y/n): `);
    const next = await lines.next();
    if (next.done) { console.error("\nStopped. Nothing was saved."); process.exit(1); }
    a = next.value.trim().toLowerCase();
  } while (!/^[yn]/.test(a));
  answers[q.key] = a.startsWith("y");
}
rl.close();
fs.writeFileSync(path.join(target, DESIGN_FILE), JSON.stringify(answers, null, 2) + "\n");
console.log(`\nSaved ${DESIGN_FILE}. Now run the audit on the same folder.`);
