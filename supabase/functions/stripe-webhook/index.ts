// Stripe webhook. The only place purchases, subscriptions, refunds and disputes are recorded.
// Logic lives in handler.ts; this file only connects the real Stripe and Supabase clients.
import Stripe from "npm:stripe@17";
import { createClient } from "npm:@supabase/supabase-js@2";
import { createWebhookHandler, type StripeEvent } from "./handler.ts";

const STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY");
const SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET");
const stripe = STRIPE_KEY ? new Stripe(STRIPE_KEY) : null;
const cryptoProvider = Stripe.createSubtleCryptoProvider();
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const UNIQUE_VIOLATION = "23505";

Deno.serve(createWebhookHandler({
  verify: stripe && SECRET
    ? async (body, sig) =>
      (await stripe.webhooks.constructEventAsync(body, sig ?? "", SECRET, undefined, cryptoProvider)) as unknown as StripeEvent
    : null,
  store: {
    async isEventProcessed(id) {
      const { data, error } = await admin.from("webhook_events").select("id").eq("id", id).maybeSingle();
      if (error) throw error;
      return !!data;
    },
    async markEventProcessed(id, type) {
      const { error } = await admin.from("webhook_events").insert({ id, type });
      if (error && error.code !== UNIQUE_VIOLATION) throw error;
    },
    async recordMarketplacePurchase(a) {
      const { data, error } = await admin.rpc("record_marketplace_purchase", {
        p_cart: a.cartId,
        p_user: a.userId,
        p_session: a.sessionId,
        p_payment_intent: a.paymentIntent,
        p_amount: a.amount,
        p_currency: a.currency,
      });
      if (error) throw error;
      return data;
    },
    async applyPaymentState(a) {
      const { data, error } = await admin.rpc("apply_payment_state", {
        p_payment_intent: a.paymentIntent,
        p_refunded: a.refunded,
        p_dispute_id: a.disputeId,
        p_dispute: a.dispute,
      });
      if (error) throw error;
      return data;
    },
    async recordReview(r) {
      const { error } = await admin.from("payment_reviews").insert({ ...r, details: r.details ?? {} });
      if (error && error.code !== UNIQUE_VIOLATION) throw error;
    },
    async upsertSubscription(s) {
      const { error } = await admin.from("subscriptions").upsert({ ...s, updated_at: new Date().toISOString() }, {
        onConflict: "user_id",
      });
      if (error) throw error;
    },
  },
}));
