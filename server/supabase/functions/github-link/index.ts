// Keeps a person's GitHub connection with their VibeGuard account, so every device has it.
// The token is encrypted before it is stored; only its own signed-in owner can get it back.
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (n: string) => Deno.env.get(n) || "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const text = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)));

/** The encryption key is derived from a server secret, so there is nothing extra to set up. */
async function vaultKey() {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(env("SUPABASE_SERVICE_ROLE_KEY")), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("vibeguard"), info: new TextEncoder().encode("github-link") },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
// the owner's id is bound in, so a stored value cannot be moved to another account
const gcm = (iv: Uint8Array, id: string) => ({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(id) });

Deno.serve(async (req: Request) => {
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  const { data: auth } = await db.auth.getUser(jwt);
  const id = auth?.user?.id;
  if (!id) return json(401, { error: "Sign in first" });
  const table = db.from("github_links");

  if (req.method === "GET") {
    const { data, error } = await table.select("login, secret, gh_id").eq("user_id", id).maybeSingle();
    if (error) return json(500, { error: "Server problem" });
    if (!data) return json(200, { link: null });
    const [iv, sealed] = data.secret.split(".").map(bytes);
    try {
      const plain = await crypto.subtle.decrypt(gcm(iv, id), await vaultKey(), sealed);
      return json(200, { link: { login: data.login, stale: !data.gh_id, token: new TextDecoder().decode(plain) } });
    } catch { return json(200, { link: null }); } // the server secret changed: connect again
  }
  if (req.method === "PUT") {
    const { token, move } = await req.json().catch(() => ({}));
    if (typeof token !== "string" || !/^[\w.-]{20,300}$/.test(token)) return json(400, { error: "Bad request" });
    // only a token GitHub accepts is stored, under the name GitHub gives for it
    const who = await fetch("https://api.github.com/user", { headers: { authorization: `Bearer ${token}`, "user-agent": "vibeguard" } });
    if (!who.ok) return json(400, { error: "GitHub did not accept the sign-in" });
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = await crypto.subtle.encrypt(gcm(iv, id), await vaultKey(), new TextEncoder().encode(token));
    const gh = await who.json();
    // one GitHub, one account: moving it needs a clear yes, and the token proves it is yours
    const other = await db.from("github_links").select("user_id").eq("gh_id", gh.id).neq("user_id", id).limit(1);
    if (other.error) return json(500, { error: "Server problem" });
    if (other.data.length) {
      if (move !== true) return json(409, { error: "in_use" });
      const gone = await db.from("github_links").delete().eq("gh_id", gh.id).neq("user_id", id);
      if (gone.error) return json(500, { error: "Server problem" });
    }
    const { error } = await table.upsert({ user_id: id, login: gh.login, gh_id: gh.id, secret: `${text(iv)}.${text(sealed)}`, updated_at: new Date().toISOString() });
    return error ? json(500, { error: "Server problem" }) : json(200, { ok: true });
  }
  if (req.method === "DELETE") {
    const { error } = await table.delete().eq("user_id", id);
    return error ? json(500, { error: "Server problem" }) : json(200, { ok: true });
  }
  return json(405, { error: "Not allowed" });
});
