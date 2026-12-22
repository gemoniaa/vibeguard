import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const CAT = "access-control-secrets";
const ROUTE_RE = /(^|\/)(app\/api\/.*route\.(js|jsx|ts|tsx|mjs)|pages\/api\/.+\.(js|jsx|ts|tsx))$/;
const AUTH_RE = /getUser\s*\(|auth\.getUser|getSession\s*\(|getServerSession|currentUser\s*\(|\bauth\s*\(\s*\)|requireAuth|withAuth|verifyJwt/;
const OWNER_RE = /user\.id|user_id|owner_id|session\.user|userId/;
const ALLOWLIST_RE = /\.(safeParse|parse)\s*\(|\bpick\s*\(|\bALLOWED|\ballowed[A-Z_]|\bwhitelist|\ballowList/i;
const SENSITIVE_TABLES = /^(profiles|users|accounts|members)$/i;

export function scanApi(root, files) {
  const out = [];
  for (const file of files) {
    const r = rel(root, file);
    if (!ROUTE_RE.test(r)) continue;
    const raw = read(file);
    const text = stripJsComments(raw);
    if (/webhook/i.test(r)) continue; // webhooks authenticate via signature (payment scanner)

    const handlers = [...text.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b|export\s+const\s+(GET|POST|PUT|PATCH|DELETE)\s*=/g)];
    const hasAuth = AUTH_RE.test(text);
    const methods = handlers.map((h) => h[1] || h[2]);
    const isWrite = methods.some((m) => m !== "GET");

    // Missing authentication
    if (handlers.length && !hasAuth) {
      const line = lineOf(text, handlers[0].index);
      out.push(finding({
        category: CAT, rule: "API-001", severity: isWrite ? "CRITICAL" : "HIGH",
        title: `${methods.join("/")} route has no authentication check`,
        file: r, line, snippet: lineText(raw, line),
        fix: "Resolve the session user first and return 401 when missing.",
      }));
    }

    // Mass assignment
    const bodyVars = [...text.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*await\s+(?:request|req)\.json\(\)/g)].map((m) => m[1]);
    if (/req\.body/.test(text)) bodyVars.push("req.body");
    const sinks = [];
    for (const v of bodyVars) {
      const esc = v.replace(/\./g, "\\.");
      const re = new RegExp(`\\.(update|insert|upsert)\\(\\s*(?:\\[\\s*)?(?:\\{\\s*\\.\\.\\.${esc}\\b|${esc}\\b)`, "g");
      for (const m of text.matchAll(re)) sinks.push(m);
    }
    for (const m of text.matchAll(/\.(update|insert|upsert)\(\s*await\s+(?:request|req)\.json\(\)/g)) sinks.push(m);
    if (sinks.length && !ALLOWLIST_RE.test(text)) {
      const m = sinks[0];
      const before = text.slice(0, m.index);
      const tbl = [...before.matchAll(/\.from\(\s*["'](\w+)["']\s*\)/g)].pop()?.[1] || "table";
      const line = lineOf(text, m.index);
      out.push(finding({
        category: CAT, rule: "API-002", severity: SENSITIVE_TABLES.test(tbl) ? "CRITICAL" : "HIGH",
        title: `Mass assignment: request body written directly to "${tbl}" without a field allow-list`,
        file: r, line, snippet: lineText(raw, line),
        fix: "Validate with a strict Zod schema and write only allow-listed fields (never role / is_admin).",
      }));
    }

    // IDOR: record looked up by URL param with no ownership comparison
    if (hasAuth && /params\.\w+/.test(text) && /\.from\(/.test(text) && !OWNER_RE.test(text)) {
      const m = text.match(/\.eq\(\s*["'][^"']+["']\s*,\s*params\.\w+/) || text.match(/params\.\w+/);
      const line = lineOf(text, m.index);
      out.push(finding({
        category: CAT, rule: "API-003", severity: "HIGH",
        title: "Possible IDOR: record fetched by URL id without an ownership check",
        file: r, line, snippet: lineText(raw, line),
        fix: 'Also filter on the caller: .eq("user_id", user.id), or compare owner and return 403/404.',
      }));
    }
  }
  return out;
}
