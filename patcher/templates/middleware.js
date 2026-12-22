import { NextResponse } from "next/server";

// Simple per-IP fixed-window rate limiter for API routes.
// NOTE: in-memory state is per serverless instance, so treat this as a first
// layer. For real protection also add the Cloudflare rate-limit rules from
// VibeGuard, or swap this for a shared store such as Upstash Ratelimit.
const WINDOW_MS = 60_000;

const RULES = [
  { match: /^\/api\/(checkout|orders?|payments?)(\/|$)/, limit: 10 },
  { match: /^\/api\/(auth|login|signin|signup|register|password|otp)(\/|$)/, limit: 10 },
  { match: /^\/api\/(ai|chat|generate|completion)(\/|$)/, limit: 10 },
  { match: /^\/api\//, limit: 60 },
];

const hits = new Map();

function rateLimit(key, limit, now) {
  const entry = hits.get(key);
  if (!entry || now - entry.start >= WINDOW_MS) {
    hits.set(key, { start: now, count: 1 });
    return { allowed: true, retryAfter: 0 };
  }
  entry.count += 1;
  if (entry.count > limit) {
    return { allowed: false, retryAfter: Math.ceil((entry.start + WINDOW_MS - now) / 1000) };
  }
  return { allowed: true, retryAfter: 0 };
}

export function middleware(request) {
  const { pathname } = new URL(request.url);
  const ruleIndex = RULES.findIndex((r) => r.match.test(pathname));
  if (ruleIndex === -1) return NextResponse.next();

  const ip = (request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
  const now = Date.now();

  if (hits.size > 5000) {
    for (const [k, v] of hits) if (now - v.start >= WINDOW_MS) hits.delete(k);
  }

  const result = rateLimit(`${ip}:${ruleIndex}`, RULES[ruleIndex].limit, now);
  if (!result.allowed) {
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(result.retryAfter) } }
    );
  }
  return NextResponse.next();
}

export const config = { matcher: ["/api/:path*"] };
