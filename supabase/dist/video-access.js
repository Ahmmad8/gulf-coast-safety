// supabase/functions/video-access/index.ts
import { createClient } from "npm:@supabase/supabase-js@2";

// supabase/functions/video-access/handler.ts
var PREVIEW_SECONDS = 60 * 30;
var FULL_SECONDS = 60 * 60 * 2;
function createVideoHandler(d) {
  const cors = {
    "Access-Control-Allow-Origin": d.site,
    "Access-Control-Allow-Headers": "authorization, content-type, apikey",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };
  const json = (body, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      "Content-Type": "application/json"
    }
  });
  const now = d.now ?? (() => /* @__PURE__ */ new Date());
  const log = d.log ?? ((m, e) => console.error(m, e));
  return async (req) => {
    try {
      return await handle(req);
    } catch (e) {
      log("video-access read failed", e);
      return json({
        error: "We could not check your access right now. Try again in a minute."
      }, 500);
    }
  };
  async function handle(req) {
    if (req.method === "OPTIONS") return new Response("ok", {
      headers: cors
    });
    if (req.method !== "POST") return json({
      error: "Method not allowed"
    }, 405);
    let productId, lang, mode;
    try {
      ({ productId, lang, mode } = await req.json());
      if (!productId || ![
        "EN",
        "ES"
      ].includes(lang) || ![
        "preview",
        "full"
      ].includes(mode)) throw new Error();
    } catch {
      return json({
        error: "Bad request"
      }, 400);
    }
    const product = await d.store.getProduct(productId);
    if (!product || product.status !== "live") return json({
      error: "This video has not been released yet."
    }, 404);
    const media = await d.store.getMedia(productId, lang);
    if (mode === "preview") {
      if (!media?.bunny_preview_id) return json({
        error: "No preview in this language yet."
      }, 404);
      return json({
        url: await d.sign(media.bunny_preview_id, PREVIEW_SECONDS)
      });
    }
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const user = token ? await d.store.getUser(token) : null;
    if (!user) return json({
      error: "Sign in to watch the full video."
    }, 401);
    const ent = await d.store.getEntitlement(user.id, productId);
    let allowed = !!ent && (ent.lang === "BOTH" || ent.lang === lang);
    if (!allowed && product.subscription_eligible) {
      const sub = await d.store.getSubscription(user.id);
      allowed = !!sub && [
        "active",
        "trialing"
      ].includes(sub.status) && (!sub.current_period_end || new Date(sub.current_period_end) > now());
    }
    if (!allowed) return json({
      error: "Your account does not include this video in this language."
    }, 403);
    if (!media?.bunny_video_id) return json({
      error: "The video file has not been uploaded yet."
    }, 404);
    return json({
      url: await d.sign(media.bunny_video_id, FULL_SECONDS)
    });
  }
}
async function bunnySign(lib, key, videoId, seconds, now = Date.now()) {
  const expires = Math.floor(now / 1e3) + seconds;
  const data = new TextEncoder().encode(key + videoId + expires);
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data))).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `https://iframe.mediadelivery.net/embed/${lib}/${videoId}?token=${hash}&expires=${expires}`;
}

// supabase/functions/video-access/index.ts
var LIB = Deno.env.get("BUNNY_LIBRARY_ID") ?? "";
var KEY = Deno.env.get("BUNNY_TOKEN_KEY") ?? "";
var admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
Deno.serve(createVideoHandler({
  site: Deno.env.get("SITE_URL") ?? "https://gcsafetygroup.com",
  sign: (id, s) => bunnySign(LIB, KEY, id, s),
  store: {
    async getProduct(id) {
      const { data, error } = await admin.from("products").select("status,subscription_eligible").eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
    async getMedia(id, lang) {
      const { data, error } = await admin.from("product_media").select("bunny_video_id,bunny_preview_id").eq("product_id", id).eq("lang", lang).maybeSingle();
      if (error) throw error;
      return data;
    },
    async getUser(token) {
      const { data, error } = await admin.auth.getUser(token);
      if (error) return null;
      return data?.user ? {
        id: data.user.id
      } : null;
    },
    async getEntitlement(userId, productId) {
      const { data, error } = await admin.from("entitlements").select("lang").eq("user_id", userId).eq("product_id", productId).maybeSingle();
      if (error) throw error;
      return data;
    },
    async getSubscription(userId) {
      const { data, error } = await admin.from("subscriptions").select("status,current_period_end").eq("user_id", userId).maybeSingle();
      if (error) throw error;
      return data;
    }
  }
}));
