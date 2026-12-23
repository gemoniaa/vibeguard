import path from "node:path";
import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const AUTH = /isLoggedIn|isAdmin|ensure\w*(?:Auth|Login|Logged)\w*|checkAuth|requireLogin|verifyUser|getUser|getSession|getServerSession|currentUser|\bauth\s*\(|requireAuth|withAuth|authenticate|isAuthenticated|verifyToken|verifyJwt|jwt\.verify|passport\.|login_required|get_current_user|current_user|permission_classes/i;
const RATE = /ratelimit|rate_limit|rate-limit|rateLimit|limiter|throttle|arcjet|unkey/i;
const PUBLIC = /(login|signin|signup|register|webhook|password|forgot|reset|otp|contact)/i;
const SENSITIVE = /(login|signin|signup|register|password|reset|otp|checkout|payment|order|chat|generate|ai)\b/i;

/** Routes outside Next.js API folders: Express-style, Flask/FastAPI, and Next.js server actions. */
export function scanServers(root, files) {
  const out = [];
  const all = files.filter((f) => /\.(js|ts|mjs|cjs|jsx|tsx|py)$/.test(f) && !/(\.test\.|\.spec\.|[\\/]tests?[\\/])/.test(f));
  const globalLimiter = all.some((f) => /\.use\([^)]*(limit|throttle)/i.test(read(f)));

  for (const file of all) {
    const r = rel(root, file);
    const raw = read(file);
    const py = path.extname(file) === ".py";
    const text = py ? raw : stripJsComments(raw);
    const add = (index, rule, severity, title, fix, category = "access-control-secrets") => {
      const line = lineOf(text, index);
      out.push(finding({ category, rule, severity, title, file: r, line, snippet: lineText(raw, line), fix }));
    };

    // Next.js server actions are public endpoints even though they look like plain functions
    if (!py && /^\s*["']use server["']/m.test(text) && !AUTH.test(text)) {
      const m = text.match(/export\s+(async\s+)?(function|const)\s+\w+/);
      if (m && /\.(insert|update|upsert|delete|create)\w*\(/.test(text))
        add(m.index, "API-004", "CRITICAL", "Server action changes data with no authentication check", "Check the session user at the top of the action.");
    }

    const re = py
      ? /@(?:app|router|bp|api)\.(route|post|put|patch|delete)\(\s*["']([^"']*)["']([^\n]*)/g
      : /\b(?:app|router|server)\.(post|put|patch|delete)\(\s*["'`]([^"'`]*)["'`]/g;
    const routes = [...text.matchAll(re)];
    const globalAuth = !py && /\.use\(\s*[^)]*(auth|verify|protect|session)/i.test(text);
    routes.forEach((m, i) => {
      if (py && m[1] === "route" && !/POST|PUT|PATCH|DELETE/.test(m[3])) return;
      const body = text.slice(m.index, routes[i + 1]?.index ?? m.index + 1500);
      const name = `${py && m[1] === "route" ? "POST" : m[1].toUpperCase()} ${m[2]}`;
      if (!globalAuth && !AUTH.test(body) && !PUBLIC.test(m[2]))
        add(m.index, "API-001", "CRITICAL", `${name} has no authentication check`, "Require a logged-in user before changing data.");
      if (SENSITIVE.test(m[2]) && !globalLimiter && !RATE.test(body))
        add(m.index, "RATE-001", "HIGH", `No rate limiting on ${name}`, "Add a rate limiter to this route.", "rate-limit-ddos");
    });
  }
  return out;
}
