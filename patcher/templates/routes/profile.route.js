import { NextResponse } from "next/server";
import { z } from "zod";
import { adminClient, getUser } from "@/lib/supabase";

// Allow-list: the ONLY fields a user may change. Anything else (role, is_admin...)
// is rejected, so privilege escalation through the request body is impossible.
const ProfileUpdate = z
  .object({ full_name: z.string().trim().min(1).max(100).optional() })
  .strict();

// PATCH /api/profile
export async function PATCH(request) {
  const user = await getUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = ProfileUpdate.safeParse(body);
  if (!parsed.success || Object.keys(parsed.data).length === 0) {
    return NextResponse.json({ error: "Invalid fields" }, { status: 400 });
  }

  const { data, error } = await adminClient()
    .from("profiles")
    .update(parsed.data)
    .eq("id", user.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: "Update failed" }, { status: 400 });
  return NextResponse.json(data);
}
