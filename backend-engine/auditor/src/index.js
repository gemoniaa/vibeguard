import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { walk, loadEnv } from "./util.js";
import { scanSecrets } from "./scanners/secrets.js";
import { scanRls } from "./scanners/rls.js";
import { scanApi } from "./scanners/api.js";
import { scanPayment } from "./scanners/payment.js";
import { scanEdge } from "./scanners/edge.js";
import { scanHygiene } from "./scanners/hygiene.js";
import { scanWeb } from "./scanners/web.js";
import { scanServers } from "./scanners/servers.js";
import { scanSaas } from "./scanners/saas.js";
import { scanHistory } from "./scanners/history.js";
import { scanSemgrep } from "./scanners/semgrep.js";
import { scanErrors } from "./scanners/errors.js";
import { scanTrust } from "./scanners/trust.js";
import { scanConfig } from "./scanners/config.js";
import { scanAccess } from "./scanners/access.js";
import { scanSession } from "./scanners/session.js";
import { scanAuthz } from "./scanners/authz.js";
import { scanStorage } from "./scanners/storage.js";
import { scanOps } from "./scanners/ops.js";
import { scanLogin } from "./scanners/login.js";
import { scanDesign, loadDesign } from "./scanners/design.js";
import { coverage } from "./coverage.js";
import { scanLogs } from "./scanners/logs.js";
import { scanExtras } from "./scanners/extras.js";
import { scanTemplates } from "./scanners/templates.js";
import { scanGitleaks } from "./scanners/gitleaks.js";
import { scanDeps, scanPyDeps, scanSupplyChain } from "./scanners/deps.js";
import { buildAreas, urgent } from "./areas.js";
import { detectStack, servesWeb } from "./stack.js";
import { checkDomainDns } from "./passive/dns.js";
import { checkLiveHeaders } from "./passive/headers.js";

// Progress lines for the desktop app; silent on the command line.
const step = (percent, text) => process.env.VG_PROGRESS && console.log(`PROGRESS ${percent}|${text}`);
const note = (text) => process.env.VG_PROGRESS && console.log(`STEP ${text}`); // the live activity list
const here = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.resolve(here, "../../.env"));

import { dropFalseAlarms } from "./false-alarms.js";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
}
const flag = (name) => process.argv.includes(`--${name}`);

const target = path.resolve(arg("target", "../demo-app"));
const outFile = path.resolve(arg("out", "../data/findings.json"));
const domain = arg("domain", flag("domain") ? process.env.TARGET_DOMAIN : null);
const url = arg("url", null);
const passiveOnly = flag("passive-only"); // URL/domain checks only, no code scanning

if (!passiveOnly && !fs.existsSync(target)) {
  console.error(`Target not found: ${target}`);
  process.exit(1);
}

const ORDER = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const files = passiveOnly ? [] : walk(target);
const notes = [];
const stack = detectStack(files);
  step(45, "Reading your code for security problems");
const SCANS = [
  ["passwords and keys written in code", () => scanSecrets(target, files)],
  ["database access rules", () => scanRls(target, files)],
  ["API routes", () => scanApi(target, files)],
  ["payments", () => scanPayment(target, files)],
  ["security headers", () => scanEdge(target, files)],
  ["risky files", () => scanHygiene(target, files)],
  ["web page attacks", () => scanWeb(target, files)],
  ["server setup", () => scanServers(target, files)],
  ["connected services", () => scanSaas(target, files)],
  ["build and install scripts", () => scanSupplyChain(target, files)],
  ["error handling", () => scanErrors(target, files)],
  ["input you should not trust", () => scanTrust(target, files)],
  ["settings files", () => scanConfig(target, files)],
  ["who can see what", () => scanAccess(target, files)],
  ["sign-in", () => scanLogin(target, files)],
  ["running the app safely", () => scanOps(target, files)],
  ["file uploads and storage", () => scanStorage(target, files)],
  ["permissions", () => scanAuthz(target, files)],
  ["sessions", () => scanSession(target, files)],
  ["logging", () => scanLogs(target, files)],
  ["other checks", () => scanExtras(target, files)],
  ["templates", () => scanTemplates(target, files)],
];
if (!passiveOnly) note(`Read ${files.length} files. No AI is used for checking: these are fixed rules`);
let findings = [];
for (const [what, scan] of passiveOnly ? [] : SCANS) {
  const found = scan();
  note(`Checked ${what}: ${found.length ? `${found.length} found` : "nothing found"}`);
  findings.push(...found);
}
let dnsRaw = null;

if (!passiveOnly) {
  const d = scanDesign(target, files);
  findings.push(...d.findings);
  notes.push(...d.notes);
  const s = scanSemgrep(target, findings);
  findings.push(...s.findings);
  notes.push(...s.notes);
  step(70, "Looking through old versions of your code");
  const h = scanHistory(target);
  findings.push(...h.findings);
  notes.push(...h.notes);
  const g = scanGitleaks(target, findings);
  findings.push(...g.findings);
  notes.push(...g.notes);
}

if (flag("deps") && !passiveOnly) {
  step(80, "Checking the outside packages you use");
  const d = scanDeps(target, files);
  findings.push(...d.findings);
  notes.push(...d.notes);
  const py = await scanPyDeps(target, files);
  findings.push(...py.findings);
  notes.push(...py.notes);
}

// Optional passive checks (read-only: DNS lookups and one GET request)
if (domain) {
  try {
    const r = await checkDomainDns(domain);
    findings.push(...r.findings);
    dnsRaw = { domain, ...r.raw };
  } catch (e) {
    notes.push(`DNS check skipped for ${domain}: ${e.code || e.message}`);
  }
}
if (url) {
  try {
    findings.push(...(await checkLiveHeaders(url)));
  } catch (e) {
    notes.push(`Live header check skipped for ${url}: ${e.message}`);
  }
}

// Code-pattern findings inside minified library files are noise. Secrets are still reported.
const minified = new Set(files.filter((f) => /\.(js|css)$/.test(f) && (/\.min\./.test(f) || fs.readFileSync(f, "utf8").split("\n", 3).some((l) => l.length > 2000))).map((f) => path.relative(target, f).split(path.sep).join("/")));
findings = findings.filter((f) => !minified.has(f.file) || !["injection", "error-handling"].includes(f.category));
findings = dropFalseAlarms(target, findings);

findings = findings
  .sort((a, b) =>
    ORDER[a.severity] - ORDER[b.severity] ||
    a.file.localeCompare(b.file) ||
    a.line - b.line ||
    a.rule.localeCompare(b.rule) ||
    a.title.localeCompare(b.title))
  .map((f, i) => ({ id: `VG-${String(i + 1).padStart(3, "0")}`, ...f }));

const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
const byCategory = {};
step(95, "Preparing your results");
for (const f of findings) {
  counts[f.severity]++;
  byCategory[f.category] = (byCategory[f.category] || 0) + 1;
}

let design = false;
try { design = !passiveOnly && !!loadDesign(target); } catch { /* reported in the notes */ }

const report = {
  generated_at: new Date().toISOString(),
  target: passiveOnly ? (domain || url || "passive") : path.basename(target),
  mode: passiveOnly ? "passive" : "code",
  summary: { total: findings.length, ...counts, by_category: byCategory },
  stack,
  dns: dnsRaw,
  notes,
  findings,
  coverage: coverage(target, files, { passiveOnly, deps: flag("deps"), stack, notes, design }),
  areas: buildAreas(findings, {
    codeChecked: !passiveOnly && files.some((f) => /\.(js|jsx|ts|tsx|mjs|cjs|py|html|sql)$/.test(f)),
    web: !passiveOnly && servesWeb(target, files),
    depsRan: flag("deps"),
    unchecked: stack.not_checked,
    notes,
  }),
  urgent: urgent(findings),
};

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(report, null, 2));

console.log(`\nVibeGuard audit of "${report.target}"\n`);
if (!passiveOnly) console.log(`Stack: ${stack.detected.join(", ") || "unknown"}\n`);
if (stack.not_checked.length) notes.unshift(`WARNING: ${stack.not_checked.join(", ")} code was NOT checked (no rules yet). Few findings does not mean it is safe.`);
if (!passiveOnly && !servesWeb(target, files)) notes.unshift("WARNING: no website or server found in this project, so website checks were skipped.");
for (const n of notes.filter((n) => n.startsWith("WARNING"))) console.log(`${n}\n`);
for (const f of findings) {
  console.log(`${f.id}  ${f.severity.padEnd(8)} ${f.file}:${f.line}  ${f.title}`);
}
for (const n of notes.filter((n) => !n.startsWith("WARNING"))) console.log(`\nNOTE: ${n}`);
console.log("\nSecurity areas:");
for (const a of report.areas) console.log(`  ${a.status.padEnd(13)} ${a.name}${a.count ? ` (${a.count})` : ""}`);
console.log(`\nTotal: ${report.summary.total}  (CRITICAL ${counts.CRITICAL}, HIGH ${counts.HIGH}, MEDIUM ${counts.MEDIUM})`);
console.log("By category: " + Object.entries(byCategory).map(([k, v]) => `${k}=${v}`).join(", "));
console.log(`Saved: ${path.relative(process.cwd(), outFile)}\n`);
