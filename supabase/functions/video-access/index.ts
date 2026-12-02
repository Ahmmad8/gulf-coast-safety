// Returns a short lived, signed Bunny Stream player URL.
// Logic lives in handler.ts; this file only connects the real Supabase client and Bunny keys.
//
// Deployment note (Phase 0, D3): this function is deployed with verify_jwt = true. Anonymous
// preview requests send the publishable key, which is not a JWT, so the Supabase gateway may
// reject previews before this code runs. Unverified; see DECISIONS.md D5. Not changed in Phase 1.
import { createClient } from "npm:@supabase/supabase-js@2";
import { bunnySign, createVideoHandler } from "./handler.ts";

const LIB = Deno.env.get("BUNNY_LIBRARY_ID") ?? "";
const KEY = Deno.env.get("BUNNY_TOKEN_KEY") ?? "";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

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
      const { data, error } = await admin.from("product_media").select("bunny_video_id,bunny_preview_id")
        .eq("product_id", id).eq("lang", lang).maybeSingle();
      if (error) throw error;
      return data;
    },
    async getUser(token) {
      const { data, error } = await admin.auth.getUser(token);
      if (error) return null; // an invalid or expired token means "not signed in"
      return data?.user ? { id: data.user.id } : null;
    },
    async getEntitlement(userId, productId) {
      const { data, error } = await admin.from("entitlements").select("lang").eq("user_id", userId).eq("product_id", productId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    async getSubscription(userId) {
      const { data, error } = await admin.from("subscriptions").select("status,current_period_end").eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  },
}));
