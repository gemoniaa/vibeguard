import path from "node:path";
import { read, rel, lineOf, lineText, stripSqlComments, finding } from "../util.js";

const CAT = "access-control-secrets";
const USER_TABLES = /^(profiles|users|accounts|members|invoices|orders|payments|subscriptions|customers)$/i;

export function scanRls(root, files) {
  const out = [];
  const sqlFiles = files.filter((f) => path.extname(f) === ".sql");

  // Collect schema facts across all migrations
  const tables = new Map(); // name -> {file, line, text, userData}
  const rlsOn = new Set();
  const policies = new Map(); // table -> [{file,line,text}]
  const texts = new Map();

  for (const f of sqlFiles) {
    const raw = read(f);
    const sql = stripSqlComments(raw);
    const r = rel(root, f);
    texts.set(r, raw);

    for (const m of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:"?public"?\.)?"?(\w+)"?\s*\(([\s\S]*?)\n\s*\)\s*;/gi)) {
      const name = m[1].toLowerCase();
      const userData = /\b(user_id|owner_id)\b/i.test(m[2]) || USER_TABLES.test(name);
      tables.set(name, { file: r, line: lineOf(sql, m.index), userData });
    }
    for (const m of sql.matchAll(/alter\s+table\s+(?:only\s+)?(?:"?public"?\.)?"?(\w+)"?\s+enable\s+row\s+level\s+security/gi)) {
      rlsOn.add(m[1].toLowerCase());
    }
    for (const m of sql.matchAll(/create\s+policy\s+(?:"[^"]+"|\w+)\s+on\s+(?:"?public"?\.)?"?(\w+)"?([\s\S]*?);/gi)) {
      const t = m[1].toLowerCase();
      if (!policies.has(t)) policies.set(t, []);
      policies.get(t).push({ file: r, line: lineOf(sql, m.index), text: m[2] });
    }

    // SECURITY DEFINER without a pinned search_path
    for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+([\w."]+)\s*\([^)]*\)[\s\S]*?\bas\s+\$/gi)) {
      if (/security\s+definer/i.test(m[0]) && !/set\s+search_path/i.test(m[0])) {
        const line = lineOf(sql, m.index);
        out.push(finding({
          category: CAT, rule: "RLS-004", severity: "HIGH",
          title: `SECURITY DEFINER function ${m[1]} has no fixed search_path`,
          file: r, line, snippet: lineText(raw, line),
          fix: "Add `set search_path = ''` (or use SECURITY INVOKER) and schema-qualify all objects.",
        }));
      }
    }
    // Views without security_invoker
    for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?view\s+([\w."]+)\s*(?:\([^)]*\))?\s*(with\s*\([^)]*\))?\s*as/gi)) {
      if (!/security_invoker\s*=\s*(true|on)/i.test(m[2] || "")) {
        const line = lineOf(sql, m.index);
        out.push(finding({
          category: CAT, rule: "RLS-005", severity: "HIGH",
          title: `View ${m[1]} is missing security_invoker = true (bypasses RLS)`,
          file: r, line, snippet: lineText(raw, line),
          fix: "Create the view `with (security_invoker = true)`.",
        }));
      }
    }
    // Public storage buckets
    for (const m of sql.matchAll(/storage\.buckets[\s\S]*?;/gi)) {
      if (/\btrue\b/i.test(m[0]) && /\bpublic\b/i.test(m[0])) {
        const line = lineOf(sql, m.index);
        out.push(finding({
          category: CAT, rule: "RLS-006", severity: "MEDIUM",
          title: "Storage bucket appears to be public",
          file: r, line, snippet: lineText(raw, line),
          fix: "Make the bucket private and serve files via signed URLs or add storage policies.",
        }));
      }
    }
  }

  // Table-level checks
  for (const [name, t] of tables) {
    const raw = texts.get(t.file);
    if (!rlsOn.has(name)) {
      out.push(finding({
        category: CAT, rule: "RLS-001", severity: t.userData ? "CRITICAL" : "HIGH",
        title: `Table "${name}" has Row Level Security disabled`,
        file: t.file, line: t.line, snippet: lineText(raw, t.line),
        fix: `alter table public.${name} enable row level security; then add ownership policies.`,
      }));
      continue;
    }
    for (const p of policies.get(name) || []) {
      const body = p.text;
      const forWhat = (body.match(/\bfor\s+(select|insert|update|delete|all)\b/i) || [, "all"])[1].toLowerCase();
      const usingTrue = /\busing\s*\(\s*true\s*\)/i.test(body);
      if ((usingTrue && (t.userData || forWhat !== "select")) || (t.userData && !/auth\.uid\(\)/i.test(body) && !/service_role/i.test(body))) {
        out.push(finding({
          category: CAT, rule: "RLS-002", severity: "HIGH",
          title: `Policy on "${name}" does not restrict rows to the owner`,
          file: p.file, line: p.line, snippet: lineText(texts.get(p.file), p.line),
          fix: "Use `using (auth.uid() = user_id)` so users only reach their own rows.",
        }));
      }
      if (["insert", "update", "all"].includes(forWhat) && !/with\s+check/i.test(body)) {
        out.push(finding({
          category: CAT, rule: "RLS-003", severity: "MEDIUM",
          title: `Write policy on "${name}" is missing WITH CHECK`,
          file: p.file, line: p.line, snippet: lineText(texts.get(p.file), p.line),
          fix: "Add `with check (auth.uid() = user_id)` so users cannot write rows for others.",
        }));
      }
    }
  }
  return out;
}
