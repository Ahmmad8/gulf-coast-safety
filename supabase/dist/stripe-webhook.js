// supabase/functions/stripe-webhook/index.ts
import Stripe from "npm:stripe@17";
import { createClient } from "npm:@supabase/supabase-js@2";

// supabase/functions/stripe-webhook/handler.ts
var idOf = (v) => typeof v === "string" ? v : v?.id ?? null;
function disputeOutcome(type, status) {
  if (type === "charge.dispute.closed") {
    if (status === "won") return "won";
    if (status === "lost") return "lost";
    if (status === "warning_closed") return "won";
    return null;
  }
  if (status === "won" || status === "warning_closed") return "won";
  if (status === "lost") return "lost";
  return "open";
}
function createWebhookHandler(d) {
  const log = d.log ?? ((m, e) => console.error(m, e));
  const text = (t, status) => new Response(t, {
    status
  });
  async function handle(ev) {
    const o = ev.data.object;
    const review = (kind, reason, extra = {}) => d.store.recordReview({
      stripe_event_id: ev.id,
      event_type: ev.type,
      kind,
      reason,
      stripe_object_id: o.id ?? null,
      ...extra
    });
    switch (ev.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        if (o.mode !== "payment") return;
        if (o.payment_status !== "paid") return;
        const money = {
          amount_cents: o.amount_total ?? null,
          currency: o.currency ?? null,
          customer_email: o.customer_details?.email ?? o.customer_email ?? null
        };
        const cartId = o.metadata?.cart_id;
        if (!cartId) {
          return review("non_marketplace", "Payment did not come from the website store (no cart reference).", {
            ...money,
            details: {
              payment_link: o.payment_link ?? null,
              payment_intent: idOf(o.payment_intent)
            }
          });
        }
        const userId = o.metadata?.user_id ?? o.client_reference_id ?? null;
        if (!userId) {
          return review("marketplace_exception", "Store payment has no customer account.", {
            ...money,
            details: {
              cart_id: cartId
            }
          });
        }
        const r = await d.store.recordMarketplacePurchase({
          cartId,
          userId,
          sessionId: o.id,
          paymentIntent: idOf(o.payment_intent),
          amount: o.amount_total ?? null,
          currency: o.currency ?? null
        });
        if (r.result === "exception") {
          return review("marketplace_exception", `Store payment could not be fulfilled: ${r.reason}.`, {
            ...money,
            details: {
              cart_id: cartId,
              user_id: userId,
              reason: r.reason
            }
          });
        }
        return;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const userId = o.metadata?.user_id;
        if (!userId) {
          return review("non_marketplace", "Subscription has no website account (not created by website checkout).", {
            details: {
              customer: idOf(o.customer),
              status: o.status
            }
          });
        }
        const end = o.current_period_end ?? o.items?.data?.[0]?.current_period_end;
        return d.store.upsertSubscription({
          user_id: userId,
          stripe_customer_id: idOf(o.customer),
          stripe_subscription_id: o.id,
          plan: o.metadata?.plan ?? null,
          status: o.status,
          current_period_end: end ? new Date(end * 1e3).toISOString() : null
        });
      }
      case "charge.refunded": {
        const refunded = o.refunded === true ? Math.max(o.amount_refunded ?? 0, o.amount ?? 0) : o.amount_refunded ?? 0;
        const r = await d.store.applyPaymentState({
          paymentIntent: idOf(o.payment_intent),
          refunded,
          disputeId: null,
          dispute: null
        });
        if (r.result === "no_order") {
          return review("non_marketplace", "Refund for a payment with no store order yet. Saved; applied automatically if the store purchase arrives later.", {
            amount_cents: o.amount_refunded ?? null,
            currency: o.currency ?? null,
            details: {
              payment_intent: idOf(o.payment_intent)
            }
          });
        }
        return;
      }
      case "charge.dispute.created":
      case "charge.dispute.updated":
      case "charge.dispute.closed": {
        const outcome = disputeOutcome(ev.type, o.status);
        if (!outcome) return;
        const r = await d.store.applyPaymentState({
          paymentIntent: idOf(o.payment_intent),
          refunded: null,
          disputeId: o.id,
          dispute: outcome
        });
        if (r.result === "no_order") {
          return review("non_marketplace", "Dispute on a payment with no store order yet. Saved; applied automatically if the store purchase arrives later.", {
            amount_cents: o.amount ?? null,
            currency: o.currency ?? null,
            details: {
              payment_intent: idOf(o.payment_intent),
              charge: idOf(o.charge),
              status: o.status
            }
          });
        }
        return;
      }
    }
  }
  return async (req) => {
    if (!d.verify) return text("Payments are not configured", 503);
    const body = await req.text();
    let ev;
    try {
      ev = await d.verify(body, req.headers.get("Stripe-Signature"));
    } catch {
      return text("Invalid signature", 400);
    }
    try {
      if (await d.store.isEventProcessed(ev.id)) return text("Already processed", 200);
    } catch (e) {
      log("event lookup failed", e);
      return text("Could not check event", 500);
    }
    try {
      await handle(ev);
      await d.store.markEventProcessed(ev.id, ev.type);
    } catch (e) {
      log(ev.type, e);
      return text("Processing failed", 500);
    }
    return text("ok", 200);
  };
}

// supabase/functions/stripe-webhook/index.ts
var STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY");
var SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET");
var stripe = STRIPE_KEY ? new Stripe(STRIPE_KEY) : null;
var cryptoProvider = Stripe.createSubtleCryptoProvider();
var admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
var UNIQUE_VIOLATION = "23505";
Deno.serve(createWebhookHandler({
  verify: stripe && SECRET ? async (body, sig) => await stripe.webhooks.constructEventAsync(body, sig ?? "", SECRET, void 0, cryptoProvider) : null,
  store: {
    async isEventProcessed(id) {
      const { data, error } = await admin.from("webhook_events").select("id").eq("id", id).maybeSingle();
      if (error) throw error;
      return !!data;
    },
    async markEventProcessed(id, type) {
      const { error } = await admin.from("webhook_events").insert({
        id,
        type
      });
      if (error && error.code !== UNIQUE_VIOLATION) throw error;
    },
    async recordMarketplacePurchase(a) {
      const { data, error } = await admin.rpc("record_marketplace_purchase", {
        p_cart: a.cartId,
        p_user: a.userId,
        p_session: a.sessionId,
        p_payment_intent: a.paymentIntent,
        p_amount: a.amount,
        p_currency: a.currency
      });
      if (error) throw error;
      return data;
    },
    async applyPaymentState(a) {
      const { data, error } = await admin.rpc("apply_payment_state", {
        p_payment_intent: a.paymentIntent,
        p_refunded: a.refunded,
        p_dispute_id: a.disputeId,
        p_dispute: a.dispute
      });
      if (error) throw error;
      return data;
    },
    async recordReview(r) {
      const { error } = await admin.from("payment_reviews").insert({
        ...r,
        details: r.details ?? {}
      });
      if (error && error.code !== UNIQUE_VIOLATION) throw error;
    },
    async upsertSubscription(s) {
      const { error } = await admin.from("subscriptions").upsert({
        ...s,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      }, {
        onConflict: "user_id"
      });
      if (error) throw error;
    }
  }
}));
