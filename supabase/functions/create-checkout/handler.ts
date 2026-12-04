// create-checkout logic. index.ts wires in the real Stripe and Supabase clients;
// tests pass their own. Prices come from the database, never from the browser.
import { buildCheckout, type CartItem, type Catalog, parseItems } from "../_shared/checkout.ts";

export interface CheckoutStore {
  /** The signed-in user for an access token, or null. */
  getUser(token: string): Promise<{ id: string; email: string | null } | null>;
  loadCatalog(productIds: string[], bundleIds: string[]): Promise<Catalog>;
  /** Stores the full cart server side (R2) and returns its id. */
  createCart(userId: string, items: CartItem[], amountCents: number): Promise<string>;
  attachSession(cartId: string, sessionId: string): Promise<void>;
}

export interface SessionCreator {
  create(
    params: Record<string, unknown>,
    opts: { idempotencyKey?: string },
  ): Promise<{ id: string; url: string | null }>;
}

export type CheckoutDeps = {
  store: CheckoutStore;
  sessions: SessionCreator | null; // null when STRIPE_SECRET_KEY is not set
  site: string;
  bothCents: number;
  plansLive: boolean;
  planPrices: Record<string, string>;
  log?: (msg: string, extra?: unknown) => void;
};

export function createCheckoutHandler(d: CheckoutDeps) {
  const cors = {
    "Access-Control-Allow-Origin": d.site,
    "Access-Control-Allow-Headers": "authorization, content-type, x-request-id, apikey",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const log = d.log ?? ((m: string, e?: unknown) => console.error(m, e));

  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    if (!d.sessions) return json({ error: "Checkout is not set up yet. Please email records@gcsafetygroup.com." }, 503);

    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    let user;
    try {
      user = await d.store.getUser(token);
    } catch (e) {
      log("getUser failed", e);
      return json({ error: "We could not check your sign in. Try again." }, 500);
    }
    if (!user) return json({ error: "Please sign in before checkout." }, 401);

    let raw: unknown;
    try {
      raw = (await req.json()).items;
    } catch {
      return json({ error: "Your cart could not be read. Refresh and try again." }, 400);
    }
    const idem = req.headers.get("x-request-id") ?? undefined;

    // Monthly plan checkout. Unchanged: refused unless the server secret PLANS_LIVE is "true".
    if (Array.isArray(raw)) {
      const plan = raw.find((i) => (i as { kind?: string })?.kind === "plan") as { id?: string } | undefined;
      if (plan) {
        const price = d.planPrices[plan.id ?? ""];
        if (!price || !d.plansLive) return json({ error: "This plan is not open yet." }, 400);
        const session = await d.sessions.create({
          mode: "subscription",
          customer_email: user.email,
          client_reference_id: user.id,
          line_items: [{ price, quantity: 1 }],
          subscription_data: { metadata: { user_id: user.id, plan: plan.id } },
          success_url: `${d.site}/#account?paid={CHECKOUT_SESSION_ID}`,
          cancel_url: `${d.site}/#plans`,
        }, { idempotencyKey: idem });
        return json({ url: session.url });
      }
    }

    const parsed = parseItems(raw);
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const items = parsed.items;

    let catalog: Catalog;
    try {
      catalog = await d.store.loadCatalog(
        items.filter((i) => i.kind === "v").map((i) => i.id),
        items.filter((i) => i.kind === "b").map((i) => i.id),
      );
    } catch (e) {
      log("loadCatalog failed", e);
      return json({ error: "We could not load the catalog. Nothing was charged. Try again." }, 500);
    }

    const built = buildCheckout(items, catalog, d.bothCents);
    if (!built.ok) return json({ error: built.error }, built.status);

    // R2: the full cart lives in the database; Stripe only carries its id.
    let cartId: string;
    try {
      cartId = await d.store.createCart(user.id, built.items, built.amount);
    } catch (e) {
      log("createCart failed", e);
      return json({ error: "We could not save your cart. Nothing was charged. Try again." }, 500);
    }

    let session: { id: string; url: string | null };
    try {
      session = await d.sessions.create({
        mode: "payment",
        customer_email: user.email,
        client_reference_id: user.id,
        line_items: built.lines.map((l) => ({
          quantity: 1,
          price_data: { currency: "usd", unit_amount: l.unit_amount, product_data: { name: l.name } },
        })),
        metadata: { user_id: user.id, cart_id: cartId },
        success_url: `${d.site}/#account?paid={CHECKOUT_SESSION_ID}`,
        cancel_url: `${d.site}/#cart`,
      }, { idempotencyKey: idem });
    } catch (e) {
      log("Stripe session create failed", e);
      return json({ error: "Stripe could not open checkout. Nothing was charged. Try again." }, 502);
    }

    // Informational link from cart to session. The webhook finds the cart through the
    // session metadata, so a failure here does not block payment or fulfillment.
    try {
      await d.store.attachSession(cartId, session.id);
    } catch (e) {
      log("attachSession failed (non-blocking)", e);
    }
    return json({ url: session.url });
  };
}
