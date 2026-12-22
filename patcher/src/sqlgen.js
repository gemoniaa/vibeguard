// Deterministic Supabase RLS migration generator (no AI needed for SQL).
const LOCKED_COLUMNS = new Set(["id", "email", "role", "is_admin", "created_at", "updated_at", "plan", "stripe_customer_id", "stripe_subscription_id"]);
const SERVER_WRITE_ONLY = /^(orders|payments|subscriptions|transactions)$/i;
const CREATE_RE = /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:"?public"?\.)?"?(\w+)"?\s*\(([\s\S]*?)\n\s*\)\s*;/gi;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\n]*/g, "");

function columns(body) {
  return body
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^(primary|foreign|unique|check|constraint|\))/i.test(l))
    .map((l) => (l.match(/^"?(\w+)"?\s+\w/) || [])[1])
    .filter(Boolean)
    .map((c) => c.toLowerCase());
}

export function generateRlsMigration(sqlTexts) {
  const sql = sqlTexts.map(strip).join("\n");
  const enabled = new Set(
    [...sql.matchAll(/alter\s+table\s+(?:only\s+)?(?:"?public"?\.)?"?(\w+)"?\s+enable\s+row\s+level\s+security/gi)].map((m) => m[1].toLowerCase())
  );

  const out = [];
  const done = [];
  for (const m of sql.matchAll(CREATE_RE)) {
    const name = m[1].toLowerCase();
    if (enabled.has(name)) continue;
    const cols = columns(m[2]);
    const t = `public.${name}`;
    const own = (col) => `(select auth.uid()) = ${col}`;
    const lines = [`-- ${name}`, `alter table ${t} enable row level security;`];

    if (cols.includes("user_id")) {
      lines.push(`create policy "${name}_select_own" on ${t} for select to authenticated using (${own("user_id")});`);
      if (!SERVER_WRITE_ONLY.test(name)) {
        lines.push(
          `create policy "${name}_insert_own" on ${t} for insert to authenticated with check (${own("user_id")});`,
          `create policy "${name}_update_own" on ${t} for update to authenticated using (${own("user_id")}) with check (${own("user_id")});`,
          `create policy "${name}_delete_own" on ${t} for delete to authenticated using (${own("user_id")});`
        );
      } else {
        lines.push(`-- writes to ${name} happen only on the server (service role), never from the browser`);
      }
    } else if (name === "profiles" || (cols.includes("id") && /references\s+auth\.users/i.test(m[2]))) {
      lines.push(
        `create policy "${name}_select_own" on ${t} for select to authenticated using (${own("id")});`,
        `create policy "${name}_update_own" on ${t} for update to authenticated using (${own("id")}) with check (${own("id")});`
      );
      const editable = cols.filter((c) => !LOCKED_COLUMNS.has(c));
      lines.push(`revoke update on ${t} from anon, authenticated;`);
      if (editable.length) lines.push(`grant update (${editable.join(", ")}) on ${t} to authenticated;  -- role and other sensitive columns stay locked`);
    } else {
      lines.push(`create policy "${name}_public_read" on ${t} for select to anon, authenticated using (true);  -- read-only catalog data`);
    }
    out.push(lines.join("\n"));
    done.push(name);
  }
  if (!out.length) return null;
  const header = [
    "-- VibeGuard: Row Level Security migration (auto-generated)",
    "-- Review in a staging project first, then run in the Supabase SQL editor.",
    "-- The service_role key bypasses RLS, so server routes keep working.",
    "",
  ].join("\n");
  return { sql: header + out.join("\n\n") + "\n", tables: done };
}
