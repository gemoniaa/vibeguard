import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// Browser-safe client (anon key)
export const supabase = createClient(url, anon);

// Server-only admin client (bypasses RLS)
export function adminClient() {
  return createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

// Resolve the logged-in user from a Bearer token
export async function getUser(request) {
  const token = (request.headers.get("authorization") || "").replace("Bearer ", "");
  if (!token) return null;
  const { data } = await supabase.auth.getUser(token);
  return data?.user ?? null;
}
