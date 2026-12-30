// Minimal stand-in for `next/server` so route handlers run in plain Node.
export const NextResponse = {
  json(body, init = {}) {
    return new Response(JSON.stringify(body), {
      status: init.status ?? 200,
      headers: { "content-type": "application/json", ...(init.headers || {}) },
    });
  },
  next() {
    return new Response(null, { status: 200, headers: { "x-middleware-next": "1" } });
  },
};
