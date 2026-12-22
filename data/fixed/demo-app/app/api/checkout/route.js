import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase";

const rateLimit = new Map();

// POST /api/checkout  { productId, quantity, price }
// BASELINE MISCONFIG #4:
//  - trusts the client-sent `price` (never reads it from the products table)
//  - no check for zero / negative / non-integer quantity
//  - no rate limiting
export async function POST(request) {
  const ip = request.headers.get("x-forwarded-for") || "anonymous";
  const now = Date.now();
  const userLimit = rateLimit.get(ip) || { count: 0, reset: now + 60000 };
  if (now > userLimit.reset) {
    userLimit.count = 0;
    userLimit.reset = now + 60000;
  }
  userLimit.count++;
  rateLimit.set(ip, userLimit);
  if (userLimit.count > 10) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const user = await getUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const productId = body.productId;
  const quantity = body.quantity;

  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
    return NextResponse.json({ error: "Invalid quantity" }, { status: 400 });
  }

  const { data: product, error: productError } = await adminClient()
    .from("products")
    .select("price_cents")
    .eq("id", productId)
    .single();

  if (productError || !product) {
    return NextResponse.json({ error: "Product not found" }, { status: 400 });
  }

  const total = product.price_cents * quantity;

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
