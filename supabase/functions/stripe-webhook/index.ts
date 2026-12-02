// Stripe webhook. The only place purchases and subscriptions are recorded.
// Every event's signature is verified, and each event is processed once.
import Stripe from "npm:stripe@17";
import { createClient } from "npm:@supabase/supabase-js@2";

const STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY");
const stripe = STRIPE_KEY ? new Stripe(STRIPE_KEY) : null;
const crypto = Stripe.createSubtleCryptoProvider();
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

type Item = { kind: "v" | "b"; id: string; lang: "EN" | "ES" | "BOTH" };
const mergeLang = (a: string | undefined, b: string) => (!a || a === b ? b : "BOTH");

async function recordPurchase(s: Stripe.Checkout.Session) {
  if (s.payment_status !== "paid") return; // async methods arrive later as checkout.session.async_payment_succeeded
  const userId = s.metadata?.user_id ?? s.client_reference_id;
  if (!userId) throw new Error("checkout session has no user");
  const items = JSON.parse(s.metadata?.items ?? "[]") as Item[];

  const { data: order, error } = await admin.from("orders").upsert({
    user_id: userId,
    stripe_session_id: s.id,
    stripe_payment_intent: typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id,
    amount_cents: s.amount_total ?? 0,
    currency: s.currency ?? "usd",
    status: "paid",
    items,
  }, { onConflict: "stripe_session_id" }).select("id").single();
  if (error) throw error;

  const grants = new Map<string, string>();
  for (const it of items) {
    let ids = [it.id];
    if (it.kind === "b") {
      const { data: b } = await admin.from("bundles").select("product_ids").eq("id", it.id).single();
      ids = b?.product_ids ?? [];
    }
    for (const id of ids) grants.set(id, mergeLang(grants.get(id), it.lang));
  }
  for (const [productId, lang] of grants) {
    const { data: cur } = await admin.from("entitlements").select("lang").eq("user_id", userId).eq("product_id", productId).maybeSingle();
    await admin.from("entitlements").upsert({
      user_id: userId, product_id: productId, lang: mergeLang(cur?.lang, lang), order_id: order.id,
    }, { onConflict: "user_id,product_id" });
  }
}

async function recordSubscription(sub: Stripe.Subscription) {
  const userId = sub.metadata?.user_id;
  if (!userId) throw new Error("subscription has no user_id metadata");
  const end = (sub as unknown as { current_period_end?: number }).current_period_end
    ?? sub.items?.data?.[0]?.current_period_end;
  await admin.from("subscriptions").upsert({
    user_id: userId,
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    stripe_subscription_id: sub.id,
    plan: sub.metadata?.plan ?? null,
    status: sub.status,
    current_period_end: end ? new Date(end * 1000).toISOString() : null,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
}

Deno.serve(async (req) => {
  if (!stripe || !Deno.env.get("STRIPE_WEBHOOK_SECRET")) return new Response("Payments are not configured", { status: 503 });
  const sig = req.headers.get("Stripe-Signature");
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe!.webhooks.constructEventAsync(body, sig!, Deno.env.get("STRIPE_WEBHOOK_SECRET")!, undefined, crypto);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }

  const { error: dup } = await admin.from("webhook_events").insert({ id: event.id, type: event.type });
  if (dup) return new Response("Already processed", { status: 200 });

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        if ((event.data.object as Stripe.Checkout.Session).mode === "payment") await recordPurchase(event.data.object as Stripe.Checkout.Session);
        break;
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await recordSubscription(event.data.object as Stripe.Subscription);
        break;
    }
  } catch (e) {
    // Let Stripe retry: forget the event so the retry is processed.
    await admin.from("webhook_events").delete().eq("id", event.id);
    console.error(event.type, e);
    return new Response("Processing failed", { status: 500 });
  }
  return new Response("ok", { status: 200 });
});
