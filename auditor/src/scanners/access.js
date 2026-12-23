import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const CAT = "access-control-secrets";
const OWNER = /user_?id|owner|userId|user\.id|current_user|session\.user|req\.user|request\.user|created_?by|tenant|org_?id/i;
const ROLE = /is_?admin|role|require_?admin|admin_?required|isStaff|is_staff|permission|authorize/i;
const LOOKUP = /findById|findUnique|findOne|findByPk|\.get_object_or_404|\.query\.get|\.filter_by\(|\.filter\(|\.eq\(|where|SELECT|DELETE\s+FROM|UPDATE\s+\w+\s+SET|\.doc\(/i;

const CALLER = /req\.(?:session|user|auth)\b|res\.locals\.user|current_?user|request\.user|owner/i;

// The route often only names its handler, which lives in another file.
function handlerBody(sources, name) {
  const def = new RegExp(`(?:this\\.|exports\\.|function\\s+|const\\s+)${name}\\b\\s*(?:=\\s*)?(?:async\\s*)?(?:function\\b\\s*)?\\(`);
  const hits = sources.map((t) => ({ t, m: t.match(def) })).filter((x) => x.m);
  if (hits.length !== 1) return "";
  const body = hits[0].t.slice(hits[0].m.index, hits[0].m.index + 1200);
  // Stop where the next function starts, so its checks are not counted for this one.
  const next = body.slice(1).search(/\n\s*(?:this\.\w+\s*=|exports\.\w+\s*=|(?:async\s+)?function\s+\w+)/);
  return next < 0 ? body : body.slice(0, next + 1);
}

/** Express, Flask and FastAPI routes. Next.js routes are covered by the API check. */
export function scanAccess(root, files) {
  const out = [];
  const sources = files.filter((f) => /\.(js|ts|mjs|cjs)$/.test(f) && !/\.min\./.test(f)).map((f) => stripJsComments(read(f)));
  for (const file of files) {
    const name = rel(root, file), py = name.endsWith(".py");
    if (!/\.(js|ts|mjs|cjs|py)$/.test(name) || /(\.test\.|\.spec\.|(^|\/)(tests?|vibeguard-tests)\/)/.test(name)) continue;
    const raw = read(file), text = py ? raw : stripJsComments(raw);
    const re = py
      ? /@(?:app|router|bp|api)\.(?:route|get|post|put|patch|delete)\(\s*["']([^"']*)["'][^\n]*/g
      : /\b(?:app|router|server)\.(?:get|post|put|patch|delete)\(\s*["'`]([^"'`]*)["'`]/g;
    const routes = [...text.matchAll(re)];
    const globalRole = !py && /\.use\(\s*[^)]*admin/i.test(text);
    const crossFile = (body) => {
      const call = body.split("\n")[0].match(/[\w$]+\.([\w$]+)\s*\)\s*;?\s*$/);
      const handler = call ? handlerBody(sources, call[1]) : "";
      return /req\.params/.test(handler) && !CALLER.test(handler) && !ROLE.test(handler);
    };
    routes.forEach((m, i) => {
      const body = text.slice(m.index, routes[i + 1]?.index ?? m.index + 1500);
      const add = (rule, title, fix) => {
        const line = lineOf(text, m.index);
        out.push(finding({ category: CAT, rule, severity: "HIGH", title, file: name, line, snippet: lineText(raw, line), fix }));
      };
      const byId = /:\w*id\b|<(?:\w+:)?\w*id>|\{\w*id\}/i.test(m[1]);
      if (byId && LOOKUP.test(body) && !OWNER.test(body) && !ROLE.test(body))
        add("IDOR-001", `${m[1]} may let one user open another user's record`, "Also check that the record belongs to the logged-in user.");
      else if (byId && !py && crossFile(body))
        add("IDOR-001", `${m[1]} may let one user open another user's record`, "Take the user id from the session, not from the address.");
      else if (/\/admin\b/i.test(m[1]) && !globalRole && !ROLE.test(body.slice(m[0].indexOf(m[1]) + m[1].length)))
        add("ADMIN-001", `${m[1]} does not check that the user is an admin`, "Check the user's role on the server.");
    });
  }
  return out;
}
