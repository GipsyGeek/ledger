import { createClient } from "npm:@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return reply({});
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: { user } } = await db.auth.getUser(req.headers.get("Authorization")?.replace("Bearer ", "") ?? "");
  if (!user) return reply({ error: "Sign in again" }, 401);
  const { name, stage, journey_id, login, server, password } = await req.json();
  if (!name || !login || !server || !password) return reply({ error: "Fill in every field" }, 400);
  if (journey_id) {
    const { data } = await db.from("journeys").select("id").eq("id", journey_id).eq("user_id", user.id).maybeSingle();
    if (!data) return reply({ error: "Journey not found" }, 403);
  }
  const key = await crypto.subtle.importKey("raw", Uint8Array.from(atob(Deno.env.get("MT5_KEY")!), c => c.charCodeAt(0)), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const enc = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(password)));
  const { data: acc, error } = await db.from("trading_accounts").insert({ user_id: user.id, name, stage, journey_id: journey_id || null, login: Number(login), server }).select().single();
  if (error) return reply({ error: error.message }, 400);
  const saved = await db.from("mt5_connections").insert({ account_id: acc.id, secret: b64(iv) + "." + b64(enc) });
  if (saved.error) { await db.from("trading_accounts").delete().eq("id", acc.id); return reply({ error: "Could not save login" }, 500); }
  return reply({ ok: true });
});
