import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const CAT = "access-control-secrets";
const OWNER = /user_?id|owner|userId|user\.id|current_user|session\.user|req\.user|request\.user|created_?by|tenant|org_?id/i;
const ROLE = /is_?admin|role|require_?admin|admin_?required|isStaff|is_staff|permission|authorize/i;
const LOOKUP = /findById|findUnique|findOne|findByPk|\.get_object_or_404|\.query\.get|\.filter_by\(|\.filter\(|\.eq\(|where|SELECT|DELETE\s+FROM|UPDATE\s+\w+\s+SET|\.doc\(/i;

/** Express, Flask and FastAPI routes. Next.js routes are covered by the API check. */
export function scanAccess(root, files) {
  const out = [];
  for (const file of files) {
    const name = rel(root, file), py = name.endsWith(".py");
    if (!/\.(js|ts|mjs|cjs|py)$/.test(name) || /(\.test\.|\.spec\.|(^|\/)(tests?|vibeguard-tests)\/)/.test(name)) continue;
    const raw = read(file), text = py ? raw : stripJsComments(raw);
    const re = py
      ? /@(?:app|router|bp|api)\.(?:route|get|post|put|patch|delete)\(\s*["']([^"']*)["'][^\n]*/g
      : /\b(?:app|router|server)\.(?:get|post|put|patch|delete)\(\s*["'`]([^"'`]*)["'`]/g;
    const routes = [...text.matchAll(re)];
    const globalRole = !py && /\.use\(\s*[^)]*admin/i.test(text);
    routes.forEach((m, i) => {
      const body = text.slice(m.index, routes[i + 1]?.index ?? m.index + 1500);
      const add = (rule, title, fix) => {
        const line = lineOf(text, m.index);
        out.push(finding({ category: CAT, rule, severity: "HIGH", title, file: name, line, snippet: lineText(raw, line), fix }));
      };
      const byId = /:\w*id\b|<(?:\w+:)?\w*id>|\{\w*id\}/i.test(m[1]);
      if (byId && LOOKUP.test(body) && !OWNER.test(body) && !ROLE.test(body))
        add("IDOR-001", `${m[1]} may let one user open another user's record`, "Also check that the record belongs to the logged-in user.");
      else if (/\/admin\b/i.test(m[1]) && !globalRole && !ROLE.test(body.slice(m[0].indexOf(m[1]) + m[1].length)))
        add("ADMIN-001", `${m[1]} does not check that the user is an admin`, "Check the user's role on the server.");
    });
  }
  return out;
}
