import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase";

// POST /api/checkout  { productId, quantity, price }
// BASELINE MISCONFIG #4:
//  - trusts the client-sent `price` (never reads it from the products table)
//  - no check for zero / negative / non-integer quantity
//  - no rate limiting
export async function POST(request) {
  const user = await getUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { productId, quantity, price } = await request.json();

  const total = price * quantity;

  const { data, error } = await adminClient()
    .from("orders")
    .insert({
      user_id: user.id,
      product_id: productId,
      quantity,
      total_cents: total,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ order: data, charged_cents: total });
}
