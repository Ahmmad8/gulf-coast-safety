// Creates a Stripe Checkout session for a signed in customer.
// Prices come from the database, never from the browser. Only products marked
// "live" (finished video files exist) can be bought.
import Stripe from "npm:stripe@17";
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE = Deno.env.get("SITE_URL") ?? "https://gcsafetygroup.com";
const STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY");
const stripe = STRIPE_KEY ? new Stripe(STRIPE_KEY) : null;
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = {
  "Access-Control-Allow-Origin": SITE,
  "Access-Control-Allow-Headers": "authorization, content-type, x-request-id, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Item = { kind: "v" | "b" | "plan"; id: string; lang?: "EN" | "ES" | "BOTH" };
const LANGS = new Set(["EN", "ES", "BOTH"]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!stripe) return json({ error: "Checkout is not set up yet. Please email stacy@gcsafetygroup.com." }, 503);

  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: auth } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return json({ error: "Please sign in before checkout." }, 401);

  let items: Item[];
  try {
    items = (await req.json()).items;
    if (!Array.isArray(items) || items.length === 0 || items.length > 50) throw new Error();
  } catch {
    return json({ error: "Your cart could not be read. Refresh and try again." }, 400);
  }

  // Monthly plan checkout (one plan at a time).
  const plan = items.find((i) => i.kind === "plan");
  if (plan) {
    const prices = JSON.parse(Deno.env.get("PLAN_PRICES") ?? "{}") as Record<string, string>;
    const price = prices[plan.id];
    if (!price || Deno.env.get("PLANS_LIVE") !== "true") return json({ error: "This plan is not open yet." }, 400);
    const session = await stripe!.checkout.sessions.create({
      mode: "subscription",
      customer_email: user.email,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      subscription_data: { metadata: { user_id: user.id, plan: plan.id } },
      success_url: `${SITE}/#account?paid={CHECKOUT_SESSION_ID}`,
      cancel_url: `${SITE}/#plans`,
    }, { idempotencyKey: req.headers.get("x-request-id") ?? undefined });
    return json({ url: session.url });
  }

  const productIds = items.filter((i) => i.kind === "v").map((i) => i.id);
  const bundleIds = items.filter((i) => i.kind === "b").map((i) => i.id);
  const [{ data: products }, { data: bundles }] = await Promise.all([
    admin.from("products").select("id,title_en,status,price_cents").in("id", productIds.length ? productIds : ["_"]),
    admin.from("bundles").select("id,title_en,product_ids,price_cents,active").in("id", bundleIds.length ? bundleIds : ["_"]),
  ]);
  const both = Number(Deno.env.get("BOTH_LANG_CENTS") ?? "2500");
  const lines: Stripe.Checkout.SessionCreateParams.LineItem[] = [];
  const clean: Item[] = [];

  for (const it of items) {
    const lang = LANGS.has(it.lang ?? "") ? it.lang! : "EN";
    if (it.kind === "v") {
      const p = products?.find((x) => x.id === it.id);
      if (!p || p.status !== "live") return json({ error: `"${p?.title_en ?? it.id}" is not available to buy yet.` }, 400);
      const cents = p.price_cents + (lang === "BOTH" ? both : 0);
      lines.push({ quantity: 1, price_data: { currency: "usd", unit_amount: cents, product_data: { name: `${p.title_en} (${lang === "BOTH" ? "EN + ES" : lang})` } } });
      clean.push({ kind: "v", id: p.id, lang });
    } else if (it.kind === "b") {
      const b = bundles?.find((x) => x.id === it.id);
      if (!b || !b.active) return json({ error: "That bundle is not available." }, 400);
      const { data: inside } = await admin.from("products").select("id,status").in("id", b.product_ids);
      if (!inside || inside.length !== b.product_ids.length || inside.some((x) => x.status !== "live")) {
        return json({ error: `"${b.title_en}" is not available to buy until every topic in it is finished.` }, 400);
      }
      const cents = b.price_cents + (lang === "BOTH" ? both * b.product_ids.length : 0);
      lines.push({ quantity: 1, price_data: { currency: "usd", unit_amount: cents, product_data: { name: `${b.title_en} (${lang === "BOTH" ? "EN + ES" : lang})` } } });
      clean.push({ kind: "b", id: b.id, lang });
    }
  }
  if (!lines.length) return json({ error: "Your cart is empty." }, 400);

  const session = await stripe!.checkout.sessions.create({
    mode: "payment",
    customer_email: user.email,
    client_reference_id: user.id,
    line_items: lines,
    metadata: { user_id: user.id, items: JSON.stringify(clean).slice(0, 500) },
    success_url: `${SITE}/#account?paid={CHECKOUT_SESSION_ID}`,
    cancel_url: `${SITE}/#cart`,
  }, { idempotencyKey: req.headers.get("x-request-id") ?? undefined });
  return json({ url: session.url });
});
