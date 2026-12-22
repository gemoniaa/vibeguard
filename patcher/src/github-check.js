import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "../../auditor/src/util.js";
import { checkGithub } from "./github.js";

loadEnv(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env"));
const arg = process.argv[2];
const repo = arg || (process.env.GITHUB_OWNER && process.env.GITHUB_REPO ? `${process.env.GITHUB_OWNER}/${process.env.GITHUB_REPO}` : "");
console.log(`\nChecking GitHub connection${repo ? ` for ${repo}` : ""}...\n`);
const r = await checkGithub({ token: process.env.GITHUB_TOKEN, repo });
for (const s of r.steps) console.log(`  ${s.ok ? "OK  " : "FAIL"} ${s.text}`);
console.log(`\n${r.ok ? "RESULT: CONNECTED" : "RESULT: NOT CONNECTED"}\n${r.message}\n`);
process.exit(r.ok ? 0 : 1);
