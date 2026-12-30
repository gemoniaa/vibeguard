// Scan history kept on this computer, and a report the person can download.
// Only titles, file names and line numbers are stored: never code or secret values.
import fs from "node:fs";
import path from "node:path";
import { EXPLAIN } from "./public/explain.js";

const KEEP = 50;
const key = (f) => `${f.rule}|${f.file}|${f.title}`;

export function readHistory(file) {
  try { const list = JSON.parse(fs.readFileSync(file, "utf8")); return Array.isArray(list) ? list : []; } catch { return []; }
}

export function addScan(file, project, report, at = new Date()) {
  const list = readHistory(file);
  const last = list.find((e) => e.project === project);
  const findings = report.findings.map(({ rule, severity, title, file: f, line }) => ({ rule, severity, title, file: f, line }));
  const now = new Set(findings.map(key)), before = new Set((last?.findings || []).map(key));
  const entry = {
    id: `${at.getTime().toString(36)}-${list.length}`, at: at.toISOString(), project,
    summary: report.summary, areas: (report.areas || []).map(({ label, name, id, status }) => ({ name: label || name || id, status })),
    // "gone" means this check no longer finds it
    gone: last ? [...before].filter((k) => !now.has(k)).length : null,
    fresh: last ? [...now].filter((k) => !before.has(k)).length : null,
    findings,
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify([entry, ...list].slice(0, KEEP)));
  return entry;
}

export const summaries = (list) => list.map(({ id, at, project, summary, gone, fresh }) => ({ id, at, project, total: summary.total, urgent: summary.CRITICAL, gone, fresh }));

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const LEVEL = { CRITICAL: "Urgent", HIGH: "Important", MEDIUM: "Worth fixing", LOW: "Minor" };

export function reportHtml(e) {
  const items = e.findings.map((f) => {
    const info = EXPLAIN[f.rule];
    return `<article><h3>${esc(LEVEL[f.severity] || f.severity)}: ${esc(info?.what || f.title)}</h3>${info ? `<p>${esc(info.risk)}</p><p><b>What to do:</b> ${esc(info.fix)}</p>` : ""}<p class="where">${esc(f.title)} (${esc(f.file)}, line ${esc(f.line)})</p></article>`;
  }).join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>VibeGuard report: ${esc(e.project)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:760px;margin:32px auto;padding:0 16px;color:#111}article{border-top:1px solid #ccc;break-inside:avoid}td{padding:4px 16px 4px 0}.where{color:#555;font-size:14px;overflow-wrap:anywhere}</style></head>
<body><h1>VibeGuard security report</h1>
<p><b>${esc(e.project)}</b><br>Checked on ${esc(new Date(e.at).toLocaleString("en-IN"))}</p>
<p>${e.summary.total} problems found, ${e.summary.CRITICAL} urgent.${e.gone === null ? "" : ` Since the last check: ${e.gone} no longer found, ${e.fresh} new.`}</p>
<h2>Areas</h2><table>${e.areas.map((a) => `<tr><td>${esc(a.name)}</td><td>${esc(a.status)}</td></tr>`).join("")}</table>
<h2>Problems</h2>${items || "<p>No problems found by these checks.</p>"}
<p class="where">This report covers only what VibeGuard can check. No tool can promise an app is 100% secure.</p>
</body></html>`;
}
