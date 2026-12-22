import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase";

// GET /api/invoices/:id
// BASELINE MISCONFIG #3b: IDOR - user is authenticated, but the invoice's
// owner (user_id) is never compared to the caller, so any user can read any invoice.
export async function GET(request, { params }) {
  const user = await getUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await adminClient()
    .from("invoices")
    .select("*")
    .eq("id", params.id)
    .eq("user_id", user.id)
    .single();

  if (error) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(data);
}
