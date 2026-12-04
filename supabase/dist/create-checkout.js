// supabase/functions/create-checkout/index.ts
import Stripe from "npm:stripe@17";
import { createClient } from "npm:@supabase/supabase-js@2";

// supabase/functions/_shared/checkout.ts
var LANGS = [
  "EN",
  "ES",
  "BOTH"
];
var needs = (lang) => lang === "BOTH" ? [
  "EN",
  "ES"
] : [
  lang
];
var fail = (status, error) => ({
  ok: false,
  status,
  error
});
function parseItems(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 50) {
    return {
      ok: false,
      error: "Your cart could not be read. Refresh and try again."
    };
  }
  const items = [];
  for (const r of raw) {
    const it = r;
    if (!it || it.kind !== "v" && it.kind !== "b" || typeof it.id !== "string" || !it.id) {
      return {
        ok: false,
        error: "Your cart could not be read. Refresh and try again."
      };
    }
    if (typeof it.lang !== "string" || !LANGS.includes(it.lang)) {
      return {
        ok: false,
        error: "Choose English, Spanish or both for every item in your cart."
      };
    }
    items.push({
      kind: it.kind,
      id: it.id,
      lang: it.lang
    });
  }
  return {
    ok: true,
    items
  };
}
function buildCheckout(items, cat, bothCents) {
  const lines = [];
  let amount = 0;
  const has = (pid, lang) => needs(lang).every((l) => (cat.media[pid] ?? []).includes(l));
  const langLabel = (l) => l === "BOTH" ? "EN + ES" : l;
  for (const it of items) {
    if (it.kind === "v") {
      const p = cat.products.find((x) => x.id === it.id);
      if (!p || p.status !== "live") return fail(400, `"${p?.title_en ?? it.id}" is not available to buy yet.`);
      if (!has(p.id, it.lang)) return fail(400, `"${p.title_en}" is not available in ${langLabel(it.lang)} yet.`);
      const cents = p.price_cents + (it.lang === "BOTH" ? bothCents : 0);
      lines.push({
        name: `${p.title_en} (${langLabel(it.lang)})`,
        unit_amount: cents
      });
      amount += cents;
    } else {
      const b = cat.bundles.find((x) => x.id === it.id);
      if (!b || !b.active) return fail(400, "That bundle is not available.");
      for (const pid of b.product_ids) {
        const p = cat.products.find((x) => x.id === pid);
        if (!p || p.status !== "live") {
          return fail(400, `"${b.title_en}" is not available to buy until every topic in it is finished.`);
        }
        if (!has(pid, it.lang)) {
          return fail(400, `"${b.title_en}" is not available in ${langLabel(it.lang)} until every topic has that video.`);
        }
      }
      const cents = b.price_cents + (it.lang === "BOTH" ? bothCents * b.product_ids.length : 0);
      lines.push({
        name: `${b.title_en} (${langLabel(it.lang)})`,
        unit_amount: cents
      });
      amount += cents;
    }
  }
  if (!lines.length) return fail(400, "Your cart is empty.");
  return {
    ok: true,
    items,
    lines,
    amount
  };
}

// supabase/functions/create-checkout/handler.ts
function createCheckoutHandler(d) {
  const cors = {
    "Access-Control-Allow-Origin": d.site,
    "Access-Control-Allow-Headers": "authorization, content-type, x-request-id, apikey",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };
  const json = (body, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      "Content-Type": "application/json"
    }
  });
  const log = d.log ?? ((m, e) => console.error(m, e));
  return async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", {
      headers: cors
    });
    if (req.method !== "POST") return json({
      error: "Method not allowed"
    }, 405);
    if (!d.sessions) return json({
      error: "Checkout is not set up yet. Please email records@gcsafetygroup.com."
    }, 503);
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    let user;
    try {
      user = await d.store.getUser(token);
    } catch (e) {
      log("getUser failed", e);
      return json({
        error: "We could not check your sign in. Try again."
      }, 500);
    }
    if (!user) return json({
      error: "Please sign in before checkout."
    }, 401);
    let raw;
    try {
      raw = (await req.json()).items;
    } catch {
      return json({
        error: "Your cart could not be read. Refresh and try again."
      }, 400);
    }
    const idem = req.headers.get("x-request-id") ?? void 0;
    if (Array.isArray(raw)) {
      const plan = raw.find((i) => i?.kind === "plan");
      if (plan) {
        const price = d.planPrices[plan.id ?? ""];
        if (!price || !d.plansLive) return json({
          error: "This plan is not open yet."
        }, 400);
        const session2 = await d.sessions.create({
          mode: "subscription",
          customer_email: user.email,
          client_reference_id: user.id,
          line_items: [
            {
              price,
              quantity: 1
            }
          ],
          subscription_data: {
            metadata: {
              user_id: user.id,
              plan: plan.id
            }
          },
          success_url: `${d.site}/#account?paid={CHECKOUT_SESSION_ID}`,
          cancel_url: `${d.site}/#plans`
        }, {
          idempotencyKey: idem
        });
        return json({
          url: session2.url
        });
      }
    }
    const parsed = parseItems(raw);
    if (!parsed.ok) return json({
      error: parsed.error
    }, 400);
    const items = parsed.items;
    let catalog;
    try {
      catalog = await d.store.loadCatalog(items.filter((i) => i.kind === "v").map((i) => i.id), items.filter((i) => i.kind === "b").map((i) => i.id));
    } catch (e) {
      log("loadCatalog failed", e);
      return json({
        error: "We could not load the catalog. Nothing was charged. Try again."
      }, 500);
    }
    const built = buildCheckout(items, catalog, d.bothCents);
    if (!built.ok) return json({
      error: built.error
    }, built.status);
    let cartId;
    try {
      cartId = await d.store.createCart(user.id, built.items, built.amount);
    } catch (e) {
      log("createCart failed", e);
      return json({
        error: "We could not save your cart. Nothing was charged. Try again."
      }, 500);
    }
    let session;
    try {
      session = await d.sessions.create({
        mode: "payment",
        customer_email: user.email,
        client_reference_id: user.id,
        line_items: built.lines.map((l) => ({
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: l.unit_amount,
            product_data: {
              name: l.name
            }
          }
        })),
        metadata: {
          user_id: user.id,
          cart_id: cartId
        },
        success_url: `${d.site}/#account?paid={CHECKOUT_SESSION_ID}`,
        cancel_url: `${d.site}/#cart`
      }, {
        idempotencyKey: idem
      });
    } catch (e) {
      log("Stripe session create failed", e);
      return json({
        error: "Stripe could not open checkout. Nothing was charged. Try again."
      }, 502);
    }
    try {
      await d.store.attachSession(cartId, session.id);
    } catch (e) {
      log("attachSession failed (non-blocking)", e);
    }
    return json({
      url: session.url
    });
  };
}

// supabase/functions/create-checkout/index.ts
var STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY");
var stripe = STRIPE_KEY ? new Stripe(STRIPE_KEY) : null;
var admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
var store = {
  async getUser(token) {
    if (!token) return null;
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user) return null;
    return {
      id: data.user.id,
      email: data.user.email ?? null
    };
  },
  async loadCatalog(productIds, bundleIds) {
    const { data: bundles, error: be } = await admin.from("bundles").select("id,title_en,product_ids,price_cents,active").in("id", bundleIds.length ? bundleIds : [
      "_"
    ]);
    if (be) throw be;
    const all = [
      .../* @__PURE__ */ new Set([
        ...productIds,
        ...(bundles ?? []).flatMap((b) => b.product_ids)
      ])
    ];
    const ids = all.length ? all : [
      "_"
    ];
    const { data: products, error: pe } = await admin.from("products").select("id,title_en,status,price_cents").in("id", ids);
    if (pe) throw pe;
    const { data: media, error: me } = await admin.from("product_media").select("product_id,lang").in("product_id", ids).not("bunny_video_id", "is", null);
    if (me) throw me;
    const m = {};
    for (const r of media ?? []) (m[r.product_id] ??= []).push(r.lang);
    return {
      products: products ?? [],
      bundles: bundles ?? [],
      media: m
    };
  },
  async createCart(userId, items, amountCents) {
    const { data, error } = await admin.from("checkout_carts").insert({
      user_id: userId,
      items,
      amount_cents: amountCents
    }).select("id").single();
    if (error) throw error;
    return data.id;
  },
  async attachSession(cartId, sessionId) {
    const { error } = await admin.from("checkout_carts").update({
      stripe_session_id: sessionId
    }).eq("id", cartId);
    if (error) throw error;
  }
};
Deno.serve(createCheckoutHandler({
  store,
  sessions: stripe ? {
    create: (p, o) => stripe.checkout.sessions.create(p, o)
  } : null,
  site: Deno.env.get("SITE_URL") ?? "https://gcsafetygroup.com",
  bothCents: Number(Deno.env.get("BOTH_LANG_CENTS") ?? "2500"),
  plansLive: Deno.env.get("PLANS_LIVE") === "true",
  planPrices: JSON.parse(Deno.env.get("PLAN_PRICES") ?? "{}")
}));
