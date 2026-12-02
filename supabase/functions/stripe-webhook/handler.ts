// Stripe webhook logic. index.ts wires in the real clients; tests pass their own.
//
// Rules (DECISIONS.md D4 and D5):
// - Every event's signature is verified before anything else.
// - An event is marked processed only AFTER its work succeeded (R9). All work is idempotent,
//   so a retry or a duplicate delivered at the same time is harmless.
// - Any database error returns 500 so Stripe retries (R10). Nothing returns 200 unless the
//   work, or the owner review record for it, was saved.
// - R1: a payment that did not come from the website store is recorded for the owner and
//   acknowledged, never treated as an error. A store payment with a missing or wrong account
//   is recorded as an exception for the owner and never unlocks anything.
// - R3: refunds and disputes update access per purchase.
//   Refund and dispute facts are saved by payment id even before the purchase event arrives,
//   so an early refund or chargeback is applied when the purchase lands.

export type PurchaseResult = { result: "ok"; order_id: string } | { result: "exception"; reason: string };
export type StateResult = { result: "ok"; order_id: string } | { result: "no_order" };

export type Review = {
  stripe_event_id: string;
  event_type: string;
  kind: "non_marketplace" | "marketplace_exception";
  reason: string;
  stripe_object_id?: string | null;
  amount_cents?: number | null;
  currency?: string | null;
  customer_email?: string | null;
  details?: Record<string, unknown>;
};

export interface WebhookStore {
  isEventProcessed(id: string): Promise<boolean>;
  /** Must not throw on a duplicate id. */
  markEventProcessed(id: string, type: string): Promise<void>;
  recordMarketplacePurchase(a: {
    cartId: string;
    userId: string;
    sessionId: string;
    paymentIntent: string | null;
    amount: number | null;
    currency: string | null;
  }): Promise<PurchaseResult>;
  applyPaymentState(a: {
    paymentIntent: string | null;
    refunded: number | null;
    disputeId: string | null;
    dispute: "open" | "won" | "lost" | null;
  }): Promise<StateResult>;
  /** Must not throw on a duplicate stripe_event_id. */
  recordReview(r: Review): Promise<void>;
  upsertSubscription(s: {
    user_id: string;
    stripe_customer_id: string | null;
    stripe_subscription_id: string;
    plan: string | null;
    status: string;
    current_period_end: string | null;
  }): Promise<void>;
}

// deno-lint-ignore no-explicit-any
type Obj = Record<string, any>;
export type StripeEvent = { id: string; type: string; data: { object: Obj } };

export type WebhookDeps = {
  store: WebhookStore;
  /** Verifies the signature and returns the event; throws if invalid. null when Stripe is not configured. */
  verify: ((body: string, signature: string | null) => Promise<StripeEvent>) | null;
  log?: (msg: string, extra?: unknown) => void;
};

const idOf = (v: unknown) => (typeof v === "string" ? v : (v as Obj | null)?.id ?? null);

/** Maps Stripe dispute statuses onto the owner's three outcomes (D4). */
export function disputeOutcome(type: string, status: string | undefined): "open" | "won" | "lost" | null {
  if (type === "charge.dispute.closed") {
    if (status === "won") return "won";
    if (status === "lost") return "lost";
    // An inquiry that closed without becoming a chargeback: nothing was taken back, restore access.
    if (status === "warning_closed") return "won";
    return null;
  }
  // created / updated: still in progress unless Stripe already reports a final status.
  if (status === "won" || status === "warning_closed") return "won";
  if (status === "lost") return "lost";
  return "open";
}

export function createWebhookHandler(d: WebhookDeps) {
  const log = d.log ?? ((m: string, e?: unknown) => console.error(m, e));
  const text = (t: string, status: number) => new Response(t, { status });

  async function handle(ev: StripeEvent): Promise<void> {
    const o = ev.data.object;
    const review = (kind: Review["kind"], reason: string, extra: Partial<Review> = {}) =>
      d.store.recordReview({
        stripe_event_id: ev.id,
        event_type: ev.type,
        kind,
        reason,
        stripe_object_id: o.id ?? null,
        ...extra,
      });

    switch (ev.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        if (o.mode !== "payment") return; // subscriptions are handled by customer.subscription.* events
        if (o.payment_status !== "paid") return; // async payments arrive later as async_payment_succeeded
        const money = {
          amount_cents: o.amount_total ?? null,
          currency: o.currency ?? null,
          customer_email: o.customer_details?.email ?? o.customer_email ?? null,
        };
        const cartId = o.metadata?.cart_id;
        if (!cartId) {
          // R1 case A: e.g. a custom production Payment Link. Not a website order.
          return review("non_marketplace", "Payment did not come from the website store (no cart reference).", {
            ...money,
            details: { payment_link: o.payment_link ?? null, payment_intent: idOf(o.payment_intent) },
          });
        }
        const userId = o.metadata?.user_id ?? o.client_reference_id ?? null;
        if (!userId) {
          return review("marketplace_exception", "Store payment has no customer account.", {
            ...money,
            details: { cart_id: cartId },
          });
        }
        const r = await d.store.recordMarketplacePurchase({
          cartId,
          userId,
          sessionId: o.id,
          paymentIntent: idOf(o.payment_intent),
          amount: o.amount_total ?? null,
          currency: o.currency ?? null,
        });
        if (r.result === "exception") {
          // R1 case B: paid, but the website cannot match it to a valid account and cart. Nothing is unlocked.
          return review("marketplace_exception", `Store payment could not be fulfilled: ${r.reason}.`, {
            ...money,
            details: { cart_id: cartId, user_id: userId, reason: r.reason },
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
            details: { customer: idOf(o.customer), status: o.status },
          });
        }
        const end = o.current_period_end ?? o.items?.data?.[0]?.current_period_end;
        return d.store.upsertSubscription({
          user_id: userId,
          stripe_customer_id: idOf(o.customer),
          stripe_subscription_id: o.id,
          plan: o.metadata?.plan ?? null,
          status: o.status,
          current_period_end: end ? new Date(end * 1000).toISOString() : null,
        });
      }

      case "charge.refunded": {
        // amount_refunded is cumulative, so several partial refunds that add up to the full
        // amount are treated as a full refund, and an older event can never lower it.
        const refunded = o.refunded === true ? Math.max(o.amount_refunded ?? 0, o.amount ?? 0) : (o.amount_refunded ?? 0);
        const r = await d.store.applyPaymentState({
          paymentIntent: idOf(o.payment_intent),
          refunded,
          disputeId: null,
          dispute: null,
        });
        if (r.result === "no_order") {
          return review(
            "non_marketplace",
            "Refund for a payment with no store order yet. Saved; applied automatically if the store purchase arrives later.",
            {
              amount_cents: o.amount_refunded ?? null,
              currency: o.currency ?? null,
              details: { payment_intent: idOf(o.payment_intent) },
            },
          );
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
          dispute: outcome,
        });
        if (r.result === "no_order") {
          return review(
            "non_marketplace",
            "Dispute on a payment with no store order yet. Saved; applied automatically if the store purchase arrives later.",
            {
              amount_cents: o.amount ?? null,
              currency: o.currency ?? null,
              details: { payment_intent: idOf(o.payment_intent), charge: idOf(o.charge), status: o.status },
            },
          );
        }
        return;
      }
    }
  }

  return async (req: Request): Promise<Response> => {
    if (!d.verify) return text("Payments are not configured", 503);
    const body = await req.text();
    let ev: StripeEvent;
    try {
      ev = await d.verify(body, req.headers.get("Stripe-Signature"));
    } catch {
      return text("Invalid signature", 400);
    }

    try {
      if (await d.store.isEventProcessed(ev.id)) return text("Already processed", 200);
    } catch (e) {
      log("event lookup failed", e);
      return text("Could not check event", 500); // R9: a database error is never "already processed"
    }

    try {
      await handle(ev);
      await d.store.markEventProcessed(ev.id, ev.type);
    } catch (e) {
      log(ev.type, e);
      return text("Processing failed", 500); // Stripe retries; the work is idempotent
    }
    return text("ok", 200);
  };
}
