import { NextResponse } from "next/server";
import { z } from "zod";
import { adminClient, getUser } from "@/lib/supabase";

// Only the product and quantity come from the client. Unknown keys (such as a
// client-sent `price`) are dropped and never used.
const CheckoutBody = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(100),
});

// POST /api/checkout  { productId, quantity }
// Rate limiting is applied in middleware.js.
export async function POST(request) {
  const user = await getUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = CheckoutBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { productId, quantity } = parsed.data;

  const admin = adminClient();

  // Price always comes from the database, never from the client.
  const { data: product, error: productError } = await admin
    .from("products")
    .select("id, price_cents")
    .eq("id", productId)
    .single();
  if (productError || !product) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  const total = product.price_cents * quantity;

  const { data: order, error } = await admin
    .from("orders")
    .insert({
      user_id: user.id,
      product_id: product.id,
      quantity,
      total_cents: total,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: "Order failed" }, { status: 400 });
  return NextResponse.json({ order, charged_cents: total });
}
