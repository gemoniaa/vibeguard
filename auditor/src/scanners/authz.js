// Trusting the browser about who you are, sending back too much, and unchecked input.
import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const SKIP = /(\.test\.|\.spec\.|\.cy\.|(^|\/)(tests?|__tests__|cypress|vibeguard-tests)\/)/;
const SERVER = /export\s+(?:async\s+)?function\s+(?:GET|POST|PUT|PATCH|DELETE)\b|\b(?:app|router)\.(?:get|post|put|patch|delete)\(|@(?:app|router|bp|api)\.(?:route|get|post|put|patch|delete)\(/;
const VALIDATED = /\bzod\b|\bz\.|\bjoi\b|\byup\b|valibot|express-validator|class-validator|ajv|pydantic|BaseModel|marshmallow|\.safeParse\(|\bvalidat\w*\s*\(|typeof\s+\w|Number\.is\w+\(|Array\.isArray\(/i;
const WRITES = /\.(?:insert|insertOne|insertMany|update|updateOne|updateMany|upsert|create|save)\(|INSERT\s+INTO|UPDATE\s+\w+\s+SET/i;

export function scanAuthz(root, files) {
  const out = [];
  for (const file of files) {
    const name = rel(root, file);
    if (!/\.(js|ts|mjs|cjs|jsx|tsx|py)$/.test(name) || SKIP.test(name) || /\.min\./.test(name)) continue;
    const raw = read(file);
    const text = name.endsWith(".py") ? raw : stripJsComments(raw);
    const add = (rule, severity, title, index, fix, category = "access-control-secrets") => {
      const line = lineOf(text, index);
      out.push(finding({ category, rule, severity, title, file: name, line, snippet: lineText(raw, line), fix }));
    };
    const client = /^\s*["']use client["']/.test(text);

    if (client) {
      const m = text.match(/\brole\s*[!=]==?\s*["']admin["']|[!\s(]\w*\.is_?admin\b/i);
      if (m) add("ADMIN-002", "MEDIUM", "Admin access is checked in the browser", m.index, "Also check the role on the server for every admin action and query.");
      continue;
    }
    const server = SERVER.test(text);
    if (!server) continue;

    const who = text.match(/(?:\.eq\(\s*["']user_?id["']\s*,\s*|\buser_?[iI]d\s*:\s*)(?:req\.(?:body|query)|body|request\.(?:json|form|args))\b[.\[]|\{[^}\n]*\buser_?[iI]d\b[^}\n]*\}\s*=\s*(?:await\s+(?:req|request)\.json\(\)|req\.body)/);
    if (who) add("IDOR-002", "HIGH", "The server believes the user id sent by the browser", who.index, "Take the user id from the logged-in session, never from the request.");

    const leak = text.match(/(?:res\.(?:json|send)|Response\.json|NextResponse\.json|jsonify)\(\s*(?:\{\s*)?(?:user|users|account|profile)s?\s*[),}]/);
    if (leak && /password(?:_?hash)?\b/i.test(text) && !/\.select\(\s*["'][^*]*-password|delete\s+\w+\.password|password(?:_?hash)?\s*[:,]\s*(?:_|undefined|false|0)\b|exclude/i.test(text)) {
      add("API-005", "HIGH", "A whole user record, which may include the password, is sent to the browser", leak.index, "Return only the fields the page needs.");
    }
    const input = text.match(/await\s+(?:req|request)\.json\(\)|\breq\.body\b|request\.(?:get_json\(|json\b|form\b)/);
    if (input && WRITES.test(text) && !VALIDATED.test(text)) {
      add("API-006", "MEDIUM", "Input is saved without checking its type or size", input.index, "Validate the input with a schema (for example Zod or Pydantic) before saving.", "error-handling");
    }
  }
  return out;
}
