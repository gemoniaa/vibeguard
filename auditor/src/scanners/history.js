import path from "node:path";
import { spawnSync } from "node:child_process";
import { walk, read, finding } from "../util.js";
import { KEY_PATTERNS, jwtRole } from "./secrets.js";

const JWT = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;
const DUMMY = /dummy|placeholder|example|your[-_]|xxxx|changeme/i;

const git = (root, args) => spawnSync("git", ["-C", root, ...args], { encoding: "utf8", timeout: 120000, maxBuffer: 200e6 });

/** Keys that were removed from the code but can still be read from old commits. */
export function scanHistory(root) {
  const inside = git(root, ["rev-parse", "--is-shallow-repository"]);
  if (inside.status !== 0) return { findings: [], notes: [] }; // not a git project
  if (inside.stdout.trim() === "true") return { findings: [], notes: ["Old commits NOT checked (only the latest commit was downloaded)."] };
  const log = git(root, ["log", "--all", "-p", "-U0", "--no-color", "--no-ext-diff", "--no-textconv", "--relative", "--format=commit %h", "--", ".", ":(exclude,glob)**/node_modules/**", ":(exclude,glob)**/vendor/**"]);
  if (log.status !== 0 || log.error) return { findings: [], notes: ["Old commits NOT checked (history could not be read)."] };

  // Keys still in the code are already reported by the normal secret check.
  const now = walk(root).filter((f) => !/^\.env(\.local)?$/.test(path.basename(f))).map(read).join("\n");
  const found = new Map();
  let commit = "", file = "";
  for (const line of log.stdout.split("\n")) {
    if (line.startsWith("commit ")) commit = line.slice(7);
    else if (line.startsWith("+++ ")) file = line.slice(4).replace(/^b\//, "");
    else if (line.startsWith("+")) {
      const hits = KEY_PATTERNS.flatMap((p) => (line.match(p.re) || []).map((key) => ({ key, name: p.name })));
      for (const key of line.match(JWT) || []) if (jwtRole(key) === "service_role") hits.push({ key, name: "Supabase service_role key" });
      // git lists newest first, so the last one kept is the commit that added the key.
      for (const h of hits) if (!DUMMY.test(h.key) && !now.includes(h.key)) found.set(h.key, { ...h, commit, file });
    }
  }
  const findings = [...found.values()].map((h) => finding({
    category: "access-control-secrets", rule: "HIST-001", severity: "CRITICAL",
    title: `Old commit ${h.commit} still contains a secret: ${h.name}`, file: h.file, line: 1,
    fix: "Change (rotate) this key now. Deleting it from the code does not remove it from history.",
  }));
  return { findings, notes: [] };
}
