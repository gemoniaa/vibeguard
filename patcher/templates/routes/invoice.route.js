import { NextResponse } from "next/server";
import { z } from "zod";
import { adminClient, getUser } from "@/lib/supabase";

const IdSchema = z.string().uuid();

// GET /api/invoices/:id
export async function GET(request, { params }) {
  const user = await getUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!IdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const { data, error } = await adminClient()
    .from("invoices")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !data) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Ownership check: callers may only read their own invoices.
  if (data.user_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return NextResponse.json(data);
}
