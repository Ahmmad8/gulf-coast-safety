// Returns a short lived, signed Bunny Stream player URL.
// Previews: anyone, for live products. Full videos: only a buyer of that
// product and language, or an active subscriber when the product is eligible.
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE = Deno.env.get("SITE_URL") ?? "https://gcsafetygroup.com";
const LIB = Deno.env.get("BUNNY_LIBRARY_ID")!;
const KEY = Deno.env.get("BUNNY_TOKEN_KEY")!;
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = {
  "Access-Control-Allow-Origin": SITE,
  "Access-Control-Allow-Headers": "authorization, content-type, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function signedUrl(videoId: string, seconds: number) {
  const expires = Math.floor(Date.now() / 1000) + seconds;
  const data = new TextEncoder().encode(KEY + videoId + expires);
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  return `https://iframe.mediadelivery.net/embed/${LIB}/${videoId}?token=${hash}&expires=${expires}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  let productId: string, lang: string, mode: string;
  try {
    ({ productId, lang, mode } = await req.json());
    if (!productId || !["EN", "ES"].includes(lang) || !["preview", "full"].includes(mode)) throw new Error();
  } catch {
    return json({ error: "Bad request" }, 400);
  }

  const { data: product } = await admin.from("products").select("status,subscription_eligible").eq("id", productId).maybeSingle();
  if (!product || product.status !== "live") return json({ error: "This video has not been released yet." }, 404);
  const { data: media } = await admin.from("product_media").select("bunny_video_id,bunny_preview_id")
    .eq("product_id", productId).eq("lang", lang).maybeSingle();

  if (mode === "preview") {
    if (!media?.bunny_preview_id) return json({ error: "No preview in this language yet." }, 404);
    return json({ url: await signedUrl(media.bunny_preview_id, 60 * 30) });
  }

  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: auth } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return json({ error: "Sign in to watch the full video." }, 401);

  const { data: ent } = await admin.from("entitlements").select("lang").eq("user_id", user.id).eq("product_id", productId).maybeSingle();
  let allowed = !!ent && (ent.lang === "BOTH" || ent.lang === lang);
  if (!allowed && product.subscription_eligible) {
    const { data: sub } = await admin.from("subscriptions").select("status,current_period_end").eq("user_id", user.id).maybeSingle();
    allowed = !!sub && ["active", "trialing"].includes(sub.status) &&
      (!sub.current_period_end || new Date(sub.current_period_end) > new Date());
  }
  if (!allowed) return json({ error: "Your account does not include this video in this language." }, 403);
  if (!media?.bunny_video_id) return json({ error: "The video file has not been uploaded yet." }, 404);
  return json({ url: await signedUrl(media.bunny_video_id, 60 * 60 * 2) });
});
