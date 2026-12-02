// Creates a Stripe Checkout session for a signed in customer.
// Logic lives in handler.ts; this file only connects the real Stripe and Supabase clients.
import Stripe from "npm:stripe@17";
import { createClient } from "npm:@supabase/supabase-js@2";
import { createCheckoutHandler } from "./handler.ts";
import type { Catalog } from "../_shared/checkout.ts";

const STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY");
const stripe = STRIPE_KEY ? new Stripe(STRIPE_KEY) : null;
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const store = {
  async getUser(token: string) {
    if (!token) return null;
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user) return null; // an invalid token is "not signed in", not a server error
    return { id: data.user.id, email: data.user.email ?? null };
  },
  async loadCatalog(productIds: string[], bundleIds: string[]): Promise<Catalog> {
    const { data: bundles, error: be } = await admin.from("bundles")
      .select("id,title_en,product_ids,price_cents,active").in("id", bundleIds.length ? bundleIds : ["_"]);
    if (be) throw be;
    const all = [...new Set([...productIds, ...(bundles ?? []).flatMap((b) => b.product_ids as string[])])];
    const ids = all.length ? all : ["_"];
    const { data: products, error: pe } = await admin.from("products")
      .select("id,title_en,status,price_cents").in("id", ids);
    if (pe) throw pe;
    const { data: media, error: me } = await admin.from("product_media")
      .select("product_id,lang").in("product_id", ids).not("bunny_video_id", "is", null);
    if (me) throw me;
    const m: Catalog["media"] = {};
    for (const r of media ?? []) (m[r.product_id] ??= []).push(r.lang);
    return { products: products ?? [], bundles: bundles ?? [], media: m };
  },
  async createCart(userId: string, items: unknown[], amountCents: number) {
    const { data, error } = await admin.from("checkout_carts")
      .insert({ user_id: userId, items, amount_cents: amountCents }).select("id").single();
    if (error) throw error;
    return data.id as string;
  },
  async attachSession(cartId: string, sessionId: string) {
    const { error } = await admin.from("checkout_carts").update({ stripe_session_id: sessionId }).eq("id", cartId);
    if (error) throw error;
  },
};

Deno.serve(createCheckoutHandler({
  store,
  sessions: stripe ? { create: (p, o) => stripe.checkout.sessions.create(p as Stripe.Checkout.SessionCreateParams, o) } : null,
  site: Deno.env.get("SITE_URL") ?? "https://gcsafetygroup.com",
  bothCents: Number(Deno.env.get("BOTH_LANG_CENTS") ?? "2500"),
  plansLive: Deno.env.get("PLANS_LIVE") === "true",
  planPrices: JSON.parse(Deno.env.get("PLAN_PRICES") ?? "{}"),
}));
