import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase";

// PATCH /api/profile
// BASELINE MISCONFIG #3a: mass assignment - the raw request body is written
// straight to the table, so a user can send { "role": "admin" }.
const rateLimitMap = new Map();
function rateLimit(ip) {
  const now = Date.now();
  const window = 60000;
  const limit = 30;
  const requests = rateLimitMap.get(ip) || [];
  const valid = requests.filter(t => now - t < window);
  if (valid.length >= limit) return false;
  valid.push(now);
  rateLimitMap.set(ip, valid);
  return true;
}

export async function PATCH(request) {
  const ip = request.headers.get("x-forwarded-for") || "127.0.0.1";
  if (!rateLimit(ip)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

  const user = await getUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const allowed = {};
  if (typeof body.name === "string") allowed.name = body.name.slice(0, 100);
  if (typeof body.bio === "string") allowed.bio = body.bio.slice(0, 500);

  const { data, error } = await adminClient()
    .from("profiles")
    .update(allowed)
    .eq("id", user.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
