import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase";

// PATCH /api/profile
// BASELINE MISCONFIG #3a: mass assignment - the raw request body is written
// straight to the table, so a user can send { "role": "admin" }.
export async function PATCH(request) {
  const user = await getUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();

  const { data, error } = await adminClient()
    .from("profiles")
    .update(body)
    .eq("id", user.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}
