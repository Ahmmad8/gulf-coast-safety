// Phase 1 backend tests. Run with supabase/tests/run.sh.
//
// What this covers: the real handler code and the real SQL migrations, against a local
// PostgreSQL 16 with a small Supabase auth stand-in, and Stripe events signed with the same
// HMAC scheme Stripe uses.
// What this does NOT cover: the Supabase platform (gateway, JWT checks, supabase-js wiring in
// index.ts), real Stripe delivery, or the live site. See DECISIONS.md D5.
import postgres from "npm:postgres@3.4.5";
import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1";
import { type CheckoutStore, createCheckoutHandler } from "../functions/create-checkout/handler.ts";
import { createWebhookHandler, type StripeEvent, type WebhookStore } from "../functions/stripe-webhook/handler.ts";
import { createVideoHandler, FULL_SECONDS, type VideoStore } from "../functions/video-access/handler.ts";
import { buildCheckout, parseItems } from "../functions/_shared/checkout.ts";

const DB = Deno.env.get("GCS_TEST_DB") ?? "postgres://postgres@127.0.0.1:54329/postgres";
const sql = postgres(DB, { max: 4, onnotice: () => {} });
const WHSEC = "local-test-signing-value-not-a-real-secret";
const opts = { sanitizeResources: false, sanitizeOps: false };

// ------------------------------------------------------------------ fixtures
const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";
const TOKENS: Record<string, { id: string; email: string }> = {
  "token-u1": { id: U1, email: "buyer1@example.com" },
  "token-u2": { id: U2, email: "buyer2@example.com" },
};

async function reset() {
  await sql`truncate order_grants, entitlements, orders, checkout_carts, payment_reviews, payment_refunds, payment_disputes, webhook_events, subscriptions, test_flags cascade`;
  await sql`update products set status = 'planned'`;
  await sql`delete from product_media`;
  // Live topics: fall (EN+ES), ladder (EN+ES), scaffold (EN only), roofedge (EN+ES), loto (EN+ES, preview EN)
  await sql`update products set status = 'live' where id in ('fall','ladder','scaffold','roofedge','loto')`;
  await sql`insert into product_media (product_id, lang, bunny_video_id, bunny_preview_id) values
    ('fall','EN','v-fall-en',null), ('fall','ES','v-fall-es',null),
    ('ladder','EN','v-ladder-en',null), ('ladder','ES','v-ladder-es',null),
    ('scaffold','EN','v-scaffold-en',null),
    ('roofedge','EN','v-roof-en',null), ('roofedge','ES','v-roof-es',null),
    ('loto','EN','v-loto-en','p-loto-en'), ('loto','ES','v-loto-es',null)`;
}

async function setupOnce() {
  await sql`create table if not exists test_flags (name text primary key)`;
  await sql`create or replace function test_fail_if_flag() returns trigger language plpgsql as $$
    begin
      if exists (select 1 from test_flags where name = tg_table_name) then
        raise exception 'test-injected failure on %', tg_table_name;
      end if;
      return new;
    end $$`;
  await sql`drop trigger if exists t_fail on entitlements`;
  await sql`create trigger t_fail before insert or update on entitlements for each row execute function test_fail_if_flag()`;
  await sql`drop trigger if exists t_fail on subscriptions`;
  await sql`create trigger t_fail before insert or update on subscriptions for each row execute function test_fail_if_flag()`;
  await sql`insert into auth.users (id, email) values (${U1}, 'buyer1@example.com'), (${U2}, 'buyer2@example.com') on conflict do nothing`;
}
await setupOnce();

// ------------------------------------------------------------------ stores backed by the local database
const dbWebhookStore: WebhookStore = {
  async isEventProcessed(id) {
    return (await sql`select 1 from webhook_events where id = ${id}`).length > 0;
  },
  async markEventProcessed(id, type) {
    await sql`insert into webhook_events (id, type) values (${id}, ${type}) on conflict (id) do nothing`;
  },
  async recordMarketplacePurchase(a) {
    const [r] = await sql`select record_marketplace_purchase(${a.cartId}::uuid, ${a.userId}::uuid, ${a.sessionId},
      ${a.paymentIntent}, ${a.amount}::int, ${a.currency}) as r`;
    return r.r;
  },
  async applyPaymentState(a) {
    const [r] = await sql`select apply_payment_state(${a.paymentIntent}, ${a.refunded}::int, ${a.disputeId}, ${a.dispute}) as r`;
    return r.r;
  },
  async recordReview(r) {
    await sql`insert into payment_reviews (stripe_event_id, event_type, kind, reason, stripe_object_id, amount_cents, currency, customer_email, details)
      values (${r.stripe_event_id}, ${r.event_type}, ${r.kind}, ${r.reason}, ${r.stripe_object_id ?? null}, ${r.amount_cents ?? null},
              ${r.currency ?? null}, ${r.customer_email ?? null}, ${sql.json((r.details ?? {}) as never)})
      on conflict (stripe_event_id) do nothing`;
  },
  async upsertSubscription(s) {
    await sql`insert into subscriptions (user_id, stripe_customer_id, stripe_subscription_id, plan, status, current_period_end)
      values (${s.user_id}, ${s.stripe_customer_id}, ${s.stripe_subscription_id}, ${s.plan}, ${s.status}, ${s.current_period_end})
      on conflict (user_id) do update set status = excluded.status, plan = excluded.plan, current_period_end = excluded.current_period_end`;
  },
};

const dbCheckoutStore: CheckoutStore = {
  getUser: async (t) => TOKENS[t] ?? null,
  async loadCatalog(productIds, bundleIds) {
    const bundles = await sql`select id, title_en, product_ids, price_cents, active from bundles where id = any(${bundleIds})`;
    const ids = [...new Set([...productIds, ...bundles.flatMap((b) => b.product_ids)])];
    const products = await sql`select id, title_en, status, price_cents from products where id = any(${ids})`;
    const media = await sql`select product_id, lang from product_media where product_id = any(${ids}) and bunny_video_id is not null`;
    const m: Record<string, ("EN" | "ES")[]> = {};
    for (const r of media) (m[r.product_id] ??= []).push(r.lang);
    // deno-lint-ignore no-explicit-any
    return { products: products as any, bundles: bundles as any, media: m };
  },
  async createCart(userId, items, amount) {
    const [r] = await sql`insert into checkout_carts (user_id, items, amount_cents) values (${userId}, ${sql.json(items)}, ${amount}) returning id`;
    return r.id;
  },
  async attachSession(cartId, sessionId) {
    await sql`update checkout_carts set stripe_session_id = ${sessionId} where id = ${cartId}`;
  },
};

const dbVideoStore: VideoStore = {
  async getProduct(id) {
    return (await sql`select status, subscription_eligible from products where id = ${id}`)[0] as never ?? null;
  },
  async getMedia(id, lang) {
    return (await sql`select bunny_video_id, bunny_preview_id from product_media where product_id = ${id} and lang = ${lang}`)[0] as never ?? null;
  },
  getUser: async (t) => (TOKENS[t] ? { id: TOKENS[t].id } : null),
  async getEntitlement(u, p) {
    return (await sql`select lang from entitlements where user_id = ${u} and product_id = ${p}`)[0] as never ?? null;
  },
  async getSubscription(u) {
    return (await sql`select status, current_period_end from subscriptions where user_id = ${u}`)[0] as never ?? null;
  },
};

/** A copy of a store whose chosen method throws, as a database error would. */
function failing<T extends object>(store: T, method: keyof T): T {
  return { ...store, [method]: () => Promise.reject(new Error(`injected failure in ${String(method)}`)) };
}

// ------------------------------------------------------------------ Stripe signing (same scheme as Stripe)
async function sign(payload: string, t = Math.floor(Date.now() / 1000)) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(WHSEC), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`));
  return `t=${t},v1=${Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
async function verify(body: string, header: string | null): Promise<StripeEvent> {
  const parts = Object.fromEntries((header ?? "").split(",").map((p) => p.split("=")));
  if (!parts.t || (await sign(body, Number(parts.t))) !== header) throw new Error("bad signature");
  return JSON.parse(body);
}

let evN = 0;
async function deliver(type: string, object: Record<string, unknown>, store: WebhookStore = dbWebhookStore, id?: string) {
  const ev = { id: id ?? `evt_test_${++evN}`, type, data: { object } };
  const body = JSON.stringify(ev);
  const handler = createWebhookHandler({ store, verify, log: () => {} });
  const res = await handler(new Request("http://local/stripe-webhook", { method: "POST", body, headers: { "Stripe-Signature": await sign(body) } }));
  return { status: res.status, text: await res.text(), id: ev.id };
}

// ------------------------------------------------------------------ checkout helpers
const created: Record<string, unknown>[] = [];
const createdKeys: (string | undefined)[] = [];
let csN = 0;
const fakeSessions = {
  async create(p: Record<string, unknown>, o: { idempotencyKey?: string }) {
    created.push(p);
    createdKeys.push(o.idempotencyKey);
    const id = `cs_test_${++csN}`;
    return { id, url: `https://checkout.example/${id}` };
  },
};
const checkout = (store: CheckoutStore = dbCheckoutStore) =>
  createCheckoutHandler({ store, sessions: fakeSessions, site: "https://gcsafetygroup.com", bothCents: 2500, plansLive: false, planPrices: {}, log: () => {} });

async function post(items: unknown, token = "token-u1", reqId: string = crypto.randomUUID(), store?: CheckoutStore) {
  const res = await checkout(store)(
    new Request("http://local/create-checkout", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "x-request-id": reqId },
      body: JSON.stringify({ items }),
    }),
  );
  return { status: res.status, body: await res.json() };
}

/** Runs a real checkout and returns the Stripe session as the webhook would receive it once paid. */
async function paidSession(items: unknown, token = "token-u1", pi = `pi_${crypto.randomUUID().slice(0, 8)}`) {
  const r = await post(items, token);
  assertEquals(r.status, 200, JSON.stringify(r.body));
  const p = created[created.length - 1] as {
    metadata: Record<string, string>;
    client_reference_id: string;
    line_items: { price_data: { unit_amount: number } }[];
  };
  const amount = p.line_items.reduce((s, l) => s + l.price_data.unit_amount, 0);
  return {
    id: `cs_test_${csN}`,
    object: "checkout.session",
    mode: "payment",
    payment_status: "paid",
    metadata: p.metadata,
    client_reference_id: p.client_reference_id,
    amount_total: amount,
    currency: "usd",
    payment_intent: pi,
    customer_details: { email: TOKENS[token].email },
  };
}

const ent = async (u: string, p: string) => (await sql`select lang from entitlements where user_id = ${u} and product_id = ${p}`)[0]?.lang ?? null;
const orders = async () => await sql`select * from orders order by created_at`;
const reviews = async () => await sql`select * from payment_reviews order by created_at`;
const charge = (pi: string, amount: number, refundedCents: number, full = false) => ({
  id: `ch_${pi}`,
  object: "charge",
  payment_intent: pi,
  amount,
  amount_refunded: refundedCents,
  refunded: full,
  currency: "usd",
});
const dispute = (pi: string, status: string, id = `dp_${pi}`) => ({
  id,
  object: "dispute",
  payment_intent: pi,
  charge: `ch_${pi}`,
  status,
  amount: 5000,
  currency: "usd",
});

// ================================================================== scenarios
Deno.test({
  name: "01 single-topic checkout creates a server cart and a Stripe session with only its id",
  ...opts,
  fn: async () => {
    await reset();
    const r = await post([{ kind: "v", id: "fall", lang: "EN" }]);
    assertEquals(r.status, 200);
    const p = created[created.length - 1] as { metadata: Record<string, string> };
    assertEquals(Object.keys(p.metadata).sort(), ["cart_id", "user_id"]);
    const [cart] = await sql`select * from checkout_carts where id = ${p.metadata.cart_id}`;
    assertEquals(cart.amount_cents, 5000);
    assertEquals(cart.items, [{ kind: "v", id: "fall", lang: "EN" }]);
  },
});

Deno.test({
  name: "02 bundle purchase grants all 4 topics",
  ...opts,
  fn: async () => {
    await reset();
    await sql`insert into product_media (product_id, lang, bunny_video_id) values ('scaffold','ES','v-scaffold-es')`;
    const s = await paidSession([{ kind: "b", id: "heights", lang: "BOTH" }]);
    assertEquals(s.amount_total, 20000 + 4 * 2500);
    assertEquals((await deliver("checkout.session.completed", s)).status, 200);
    for (const t of ["fall", "ladder", "scaffold", "roofedge"]) assertEquals(await ent(U1, t), "BOTH");
  },
});

Deno.test({
  name: "03 valid store payment with an account: order, grant, entitlement, cart marked paid",
  ...opts,
  fn: async () => {
    await reset();
    const s = await paidSession([{ kind: "v", id: "fall", lang: "ES" }]);
    const r = await deliver("checkout.session.completed", s);
    assertEquals(r.status, 200);
    const [o] = await orders();
    assertEquals([o.status, o.amount_cents, o.stripe_payment_intent], ["paid", 5000, s.payment_intent]);
    assertEquals(await ent(U1, "fall"), "ES");
    assertEquals((await sql`select status from checkout_carts where id = ${s.metadata.cart_id}`)[0].status, "paid");
    assertEquals((await reviews()).length, 0);
  },
});

Deno.test({
  name: "04 R1 case A: payment with no store reference is recorded for review and acknowledged",
  ...opts,
  fn: async () => {
    await reset();
    const r = await deliver("checkout.session.completed", {
      id: "cs_link_1",
      mode: "payment",
      payment_status: "paid",
      payment_link: "plink_250",
      amount_total: 25000,
      currency: "usd",
      metadata: {},
      customer_details: { email: "roofer@example.com" },
      payment_intent: "pi_link_1",
    });
    assertEquals(r.status, 200);
    const [rv] = await reviews();
    assertEquals([rv.kind, rv.amount_cents, rv.customer_email], ["non_marketplace", 25000, "roofer@example.com"]);
    assertEquals((await orders()).length, 0);
    assertEquals((await sql`select count(*)::int as n from entitlements`)[0].n, 0);
  },
});

Deno.test({
  name: "05 R1 case B: store payment with a wrong or missing account is an exception, nothing unlocked",
  ...opts,
  fn: async () => {
    await reset();
    const s = await paidSession([{ kind: "v", id: "fall", lang: "EN" }]);
    const wrong = await deliver("checkout.session.completed", { ...s, metadata: { ...s.metadata, user_id: U2 }, client_reference_id: U2 });
    assertEquals(wrong.status, 200);
    const missing = await deliver("checkout.session.completed", { ...s, id: "cs_x", metadata: { cart_id: s.metadata.cart_id }, client_reference_id: null });
    assertEquals(missing.status, 200);
    const rv = await reviews();
    assertEquals(rv.map((r) => r.kind), ["marketplace_exception", "marketplace_exception"]);
    assertMatch(rv[0].reason, /account_mismatch/);
    assertEquals((await orders()).length, 0);
    assertEquals([await ent(U1, "fall"), await ent(U2, "fall")], [null, null]);
  },
});

Deno.test({
  name: "05b R1 case B: exception that cannot be recorded returns 500 so Stripe retries",
  ...opts,
  fn: async () => {
    await reset();
    const s = await paidSession([{ kind: "v", id: "fall", lang: "EN" }]);
    const r = await deliver("checkout.session.completed", { ...s, metadata: { ...s.metadata, user_id: U2 } }, failing(dbWebhookStore, "recordReview"));
    assertEquals(r.status, 500);
    assertEquals((await sql`select count(*)::int as n from webhook_events`)[0].n, 0);
  },
});

Deno.test({
  name: "06 guest checkout is not built: no sign in means 401",
  ...opts,
  fn: async () => {
    await reset();
    const r = await post([{ kind: "v", id: "fall", lang: "EN" }], "no-such-token");
    assertEquals(r.status, 401);
    assertEquals((await sql`select count(*)::int as n from checkout_carts`)[0].n, 0);
  },
});

Deno.test({
  name: "07 duplicate webhook event is processed once",
  ...opts,
  fn: async () => {
    await reset();
    const s = await paidSession([{ kind: "v", id: "fall", lang: "EN" }]);
    const a = await deliver("checkout.session.completed", s, dbWebhookStore, "evt_dup");
    const b = await deliver("checkout.session.completed", s, dbWebhookStore, "evt_dup");
    assertEquals([a.status, b.status, b.text], [200, 200, "Already processed"]);
    assertEquals((await orders()).length, 1);
  },
});

Deno.test({
  name: "08 R9 event-record failure is a 500, never 'already processed'; the retry is safe",
  ...opts,
  fn: async () => {
    await reset();
    const s = await paidSession([{ kind: "v", id: "fall", lang: "EN" }]);
    const a = await deliver("checkout.session.completed", s, failing(dbWebhookStore, "markEventProcessed"), "evt_r9");
    assertEquals(a.status, 500);
    const lookupFail = await deliver("checkout.session.completed", s, failing(dbWebhookStore, "isEventProcessed"), "evt_r9");
    assertEquals([lookupFail.status, lookupFail.text], [500, "Could not check event"]);
    const b = await deliver("checkout.session.completed", s, dbWebhookStore, "evt_r9");
    assertEquals(b.status, 200);
    assertEquals((await orders()).length, 1);
    assertEquals((await sql`select count(*)::int as n from order_grants`)[0].n, 1);
  },
});

Deno.test({
  name: "09 R10 entitlement failure rolls back the whole purchase and returns 500; retry succeeds",
  ...opts,
  fn: async () => {
    await reset();
    const s = await paidSession([{ kind: "v", id: "fall", lang: "EN" }]);
    await sql`insert into test_flags values ('entitlements')`;
    const a = await deliver("checkout.session.completed", s, dbWebhookStore, "evt_r10e");
    assertEquals(a.status, 500);
    assertEquals([(await orders()).length, (await sql`select count(*)::int as n from order_grants`)[0].n], [0, 0]);
    await sql`delete from test_flags`;
    assertEquals((await deliver("checkout.session.completed", s, dbWebhookStore, "evt_r10e")).status, 200);
    assertEquals(await ent(U1, "fall"), "EN");
  },
});

Deno.test({
  name: "10 R10 subscription write failure returns 500",
  ...opts,
  fn: async () => {
    await reset();
    await sql`insert into test_flags values ('subscriptions')`;
    const sub = {
      id: "sub_1",
      object: "subscription",
      status: "active",
      customer: "cus_1",
      metadata: { user_id: U1, plan: "starter" },
      items: { data: [{ current_period_end: 1900000000 }] },
    };
    assertEquals((await deliver("customer.subscription.created", sub)).status, 500);
    await sql`delete from test_flags`;
    assertEquals((await deliver("customer.subscription.created", sub)).status, 200);
    assertEquals((await sql`select status from subscriptions where user_id = ${U1}`)[0].status, "active");
  },
});

Deno.test({
  name: "11 R10 bundle lookup failure rolls back and returns 500",
  ...opts,
  fn: async () => {
    await reset();
    const s = await paidSession([{ kind: "b", id: "heights", lang: "EN" }]);
    await sql`alter table bundles rename to bundles_off`;
    // A fresh connection so no cached query plan hides the missing table.
    const fresh = postgres(DB, { max: 1, onnotice: () => {} });
    try {
      const store = {
        ...dbWebhookStore,
        async recordMarketplacePurchase(a: Parameters<WebhookStore["recordMarketplacePurchase"]>[0]) {
          const [r] =
            await fresh`select record_marketplace_purchase(${a.cartId}::uuid, ${a.userId}::uuid, ${a.sessionId}, ${a.paymentIntent}, ${a.amount}::int, ${a.currency}) as r`;
          return r.r;
        },
      };
      assertEquals((await deliver("checkout.session.completed", s, store)).status, 500);
      assertEquals((await orders()).length, 0);
    } finally {
      await fresh.end();
      await sql`alter table bundles_off rename to bundles`;
    }
  },
});

Deno.test({
  name: "12 other database failures (review, purchase, payment state) all return 500",
  ...opts,
  fn: async () => {
    await reset();
    const s = await paidSession([{ kind: "v", id: "fall", lang: "EN" }]);
    assertEquals((await deliver("checkout.session.completed", s, failing(dbWebhookStore, "recordMarketplacePurchase"))).status, 500);
    assertEquals((await deliver("charge.refunded", charge("pi_x", 5000, 5000, true), failing(dbWebhookStore, "applyPaymentState"))).status, 500);
    assertEquals((await deliver("checkout.session.completed", { ...s, metadata: {} }, failing(dbWebhookStore, "recordReview"))).status, 500);
    // Checkout side: a failed cart save charges nothing and returns 500 before Stripe is called.
    const before = created.length;
    const r = await post([{ kind: "v", id: "fall", lang: "EN" }], "token-u1", crypto.randomUUID(), failing(dbCheckoutStore, "createCart"));
    assertEquals([r.status, created.length], [500, before]);
  },
});

Deno.test({
  name: "13 malformed and oversized carts are rejected; a cart reference that does not exist is an exception",
  ...opts,
  fn: async () => {
    await reset();
    const big = Array.from({ length: 51 }, () => ({ kind: "v", id: "fall", lang: "EN" }));
    assertEquals((await post(big)).status, 400);
    assertEquals((await post([{ kind: "x", id: "fall", lang: "EN" }])).status, 400);
    assertEquals((await post("not-a-list")).status, 400);
    // A cart of 50 items, far past the old 500-character metadata limit, is stored whole.
    const fifty = Array.from({ length: 50 }, () => ({ kind: "v", id: "fall", lang: "EN" }));
    const ok = await post(fifty);
    assertEquals(ok.status, 200);
    const p = created[created.length - 1] as { metadata: Record<string, string> };
    assertEquals((await sql`select jsonb_array_length(items) as n from checkout_carts where id = ${p.metadata.cart_id}`)[0].n, 50);
    const ghost = await deliver("checkout.session.completed", {
      id: "cs_ghost",
      mode: "payment",
      payment_status: "paid",
      amount_total: 5000,
      currency: "usd",
      metadata: { cart_id: "00000000-0000-0000-0000-000000000000", user_id: U1 },
      payment_intent: "pi_ghost",
    });
    assertEquals(ghost.status, 200);
    assertMatch((await reviews())[0].reason, /cart_not_found/);
    const tampered = await paidSession([{ kind: "v", id: "fall", lang: "EN" }]);
    await deliver("checkout.session.completed", { ...tampered, amount_total: 100 });
    assertMatch((await reviews())[1].reason, /amount_mismatch/);
    assertEquals((await orders()).length, 0);
  },
});

Deno.test({
  name: "14 R4 repeated checkout: each new request id makes a new cart and session; a repeated id reuses Stripe's idempotency key",
  ...opts,
  fn: async () => {
    await reset();
    const n0 = created.length;
    await post([{ kind: "v", id: "fall", lang: "EN" }], "token-u1", "req-A");
    await post([{ kind: "v", id: "fall", lang: "EN" }], "token-u1", "req-B");
    await post([{ kind: "v", id: "fall", lang: "EN" }], "token-u1", "req-B");
    assertEquals(createdKeys.slice(n0), ["req-A", "req-B", "req-B"]);
    assertEquals((await sql`select count(*)::int as n from checkout_carts`)[0].n, 3);
    // Documented, not changed: the browser sends a new id per click, so 2 clicks give 2 open
    // Stripe pages. A charge needs the customer to complete a page; each paid page is its own order.
  },
});

async function bought(lang = "EN", pi = `pi_${crypto.randomUUID().slice(0, 8)}`) {
  const s = await paidSession([{ kind: "v", id: "fall", lang }], "token-u1", pi);
  assertEquals((await deliver("checkout.session.completed", s)).status, 200);
  return pi;
}
const orderBy = async (pi: string) => (await sql`select * from orders where stripe_payment_intent = ${pi}`)[0];

Deno.test({
  name: "15 full refund removes access to that purchase only",
  ...opts,
  fn: async () => {
    await reset();
    const a = await bought("EN");
    const s = await paidSession([{ kind: "v", id: "ladder", lang: "EN" }]);
    await deliver("checkout.session.completed", s);
    await deliver("charge.refunded", charge(a, 5000, 5000, true));
    assertEquals([(await orderBy(a)).status, await ent(U1, "fall"), await ent(U1, "ladder")], ["refunded", null, "EN"]);
  },
});

Deno.test({
  name: "15b a refund on one purchase leaves access bought in another purchase of the same topic",
  ...opts,
  fn: async () => {
    await reset();
    const a = await bought("EN");
    await bought("EN");
    await deliver("charge.refunded", charge(a, 5000, 5000, true));
    assertEquals(await ent(U1, "fall"), "EN");
  },
});

Deno.test({
  name: "16 partial refund keeps access",
  ...opts,
  fn: async () => {
    await reset();
    const a = await bought();
    await deliver("charge.refunded", charge(a, 5000, 2000));
    assertEquals([(await orderBy(a)).status, await ent(U1, "fall")], ["partially_refunded", "EN"]);
  },
});

Deno.test({
  name: "17 several partial refunds that add up to the full amount remove access",
  ...opts,
  fn: async () => {
    await reset();
    const a = await bought();
    await deliver("charge.refunded", charge(a, 5000, 2000));
    assertEquals(await ent(U1, "fall"), "EN");
    await deliver("charge.refunded", charge(a, 5000, 5000, true));
    assertEquals([(await orderBy(a)).status, await ent(U1, "fall")], ["refunded", null]);
  },
});

Deno.test({
  name: "18 chargeback opened pauses access",
  ...opts,
  fn: async () => {
    await reset();
    const a = await bought();
    await deliver("charge.dispute.created", dispute(a, "needs_response"));
    const g = (await sql`select status from order_grants`)[0].status;
    assertEquals([(await orderBy(a)).status, g, await ent(U1, "fall")], ["disputed", "paused", null]);
  },
});

Deno.test({
  name: "19 chargeback won restores access",
  ...opts,
  fn: async () => {
    await reset();
    const a = await bought();
    await deliver("charge.dispute.created", dispute(a, "needs_response"));
    assertEquals(await ent(U1, "fall"), null, "paused while the dispute is open");
    await deliver("charge.dispute.closed", dispute(a, "won"));
    assertEquals([(await orderBy(a)).status, await ent(U1, "fall")], ["paid", "EN"]);
  },
});

Deno.test({
  name: "20 chargeback lost keeps access removed",
  ...opts,
  fn: async () => {
    await reset();
    const a = await bought();
    await deliver("charge.dispute.created", dispute(a, "needs_response"));
    assertEquals(await ent(U1, "fall"), null, "paused while the dispute is open");
    await deliver("charge.dispute.closed", dispute(a, "lost"));
    assertEquals([(await orderBy(a)).status, await ent(U1, "fall")], ["dispute_lost", null]);
  },
});

Deno.test({
  name: "21 duplicate and out-of-order refund and dispute events are safe",
  ...opts,
  fn: async () => {
    await reset();
    const a = await bought();
    // The final outcome arrives before the opening event: the late 'open' must not pause access again.
    await deliver("charge.dispute.closed", dispute(a, "won"));
    await deliver("charge.dispute.created", dispute(a, "needs_response"));
    assertEquals([(await orderBy(a)).dispute_status, await ent(U1, "fall")], ["won", "EN"]);
    // A newer cumulative refund is never lowered by an older one.
    const b = await bought("EN");
    await deliver("charge.refunded", charge(b, 5000, 5000, true));
    await deliver("charge.refunded", charge(b, 5000, 2000));
    assertEquals((await orderBy(b)).refunded_cents, 5000);
    // An early refund (no order yet) is saved and flagged for the owner; tests 30 to 33 cover applying it later.
    const pi = "pi_early";
    await deliver("charge.refunded", charge(pi, 5000, 5000, true));
    assertEquals((await reviews()).at(-1)?.kind, "non_marketplace");
    assertEquals((await sql`select refunded_cents from payment_refunds where payment_intent = ${pi}`)[0].refunded_cents, 5000);
    const dup = await deliver("charge.refunded", charge(b, 5000, 5000, true), dbWebhookStore, "evt_ref_dup");
    const dup2 = await deliver("charge.refunded", charge(b, 5000, 5000, true), dbWebhookStore, "evt_ref_dup");
    assertEquals([dup.status, dup2.text], [200, "Already processed"]);
  },
});

Deno.test({
  name: "22-24 EN, ES and BOTH purchases succeed when the files exist",
  ...opts,
  fn: async () => {
    await reset();
    for (const lang of ["EN", "ES", "BOTH"]) assertEquals((await post([{ kind: "v", id: "fall", lang }])).status, 200, lang);
    const amounts = (await sql`select amount_cents from checkout_carts order by created_at`).map((r) => r.amount_cents);
    assertEquals(amounts, [5000, 5000, 7500]);
  },
});

Deno.test({
  name: "25 a language whose full video is missing is refused, never swapped",
  ...opts,
  fn: async () => {
    await reset();
    const es = await post([{ kind: "v", id: "scaffold", lang: "ES" }]);
    const both = await post([{ kind: "v", id: "scaffold", lang: "BOTH" }]);
    assertEquals([es.status, both.status], [400, 400]);
    assertMatch(es.body.error, /not available in ES/);
    assertEquals((await sql`select count(*)::int as n from checkout_carts`)[0].n, 0);
  },
});

Deno.test({
  name: "26 a bundle with a topic missing the chosen language is refused",
  ...opts,
  fn: async () => {
    await reset();
    const r = await post([{ kind: "b", id: "heights", lang: "ES" }]);
    assertEquals(r.status, 400);
    assertMatch(r.body.error, /until every topic has that video/);
  },
});

Deno.test({
  name: "27 invalid, missing and unsupported language values are rejected",
  ...opts,
  fn: async () => {
    await reset();
    for (const lang of ["FR", "", null, "en", undefined]) {
      const r = await post([{ kind: "v", id: "fall", lang }]);
      assertEquals(r.status, 400, String(lang));
      assertMatch(r.body.error, /English, Spanish or both/);
    }
    assertEquals((await sql`select count(*)::int as n from checkout_carts`)[0].n, 0);
    // Pure rule check as well.
    assert(!parseItems([{ kind: "v", id: "fall" }]).ok);
    assert(
      !buildCheckout([{ kind: "v", id: "fall", lang: "ES" }], {
        products: [{ id: "fall", title_en: "Fall", status: "live", price_cents: 5000 }],
        bundles: [],
        media: { fall: ["EN"] },
      }, 2500).ok,
    );
  },
});

const video = createVideoHandler({ store: dbVideoStore, site: "https://gcsafetygroup.com", sign: async (id, s) => `https://signed.example/${id}?ttl=${s}` });
const watch = async (body: unknown, token?: string) => {
  const res = await video(
    new Request("http://local/video-access", {
      method: "POST",
      body: JSON.stringify(body),
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }),
  );
  return { status: res.status, body: await res.json() };
};

Deno.test({
  name: "28 preview works without sign in at the function level (gateway JWT check NOT tested)",
  ...opts,
  fn: async () => {
    await reset();
    const r = await watch({ productId: "loto", lang: "EN", mode: "preview" });
    assertEquals(r.status, 200);
    assertMatch(r.body.url, /p-loto-en\?ttl=1800/);
    assertEquals((await watch({ productId: "loto", lang: "ES", mode: "preview" })).status, 404);
    assertEquals((await watch({ productId: "heat", lang: "EN", mode: "preview" })).status, 404); // not live
  },
});

Deno.test({
  name: "29 revoked or paused access stops NEW links; issued links last until they expire (2 hours)",
  ...opts,
  fn: async () => {
    await reset();
    const a = await bought("EN");
    const ok = await watch({ productId: "fall", lang: "EN", mode: "full" }, "token-u1");
    assertEquals(ok.status, 200);
    assertMatch(ok.body.url, new RegExp(`ttl=${FULL_SECONDS}$`));
    assertEquals((await watch({ productId: "fall", lang: "ES", mode: "full" }, "token-u1")).status, 403);
    await deliver("charge.refunded", charge(a, 5000, 5000, true));
    assertEquals((await watch({ productId: "fall", lang: "EN", mode: "full" }, "token-u1")).status, 403);
  },
});

Deno.test({
  name: "S1 security: anon and signed-in users cannot call the payment functions or read the review queue",
  ...opts,
  fn: async () => {
    await reset();
    for (const role of ["anon", "authenticated"]) {
      for (
        const call of [
          "select apply_payment_state('pi', 1, null, null)",
          "select record_marketplace_purchase(gen_random_uuid(), gen_random_uuid(), 's', 'pi', 1, 'usd')",
          "select refresh_entitlement(gen_random_uuid(), 'fall')",
        ]
      ) {
        let denied = false;
        try {
          await sql.begin(async (tx) => {
            await tx.unsafe(`set local role ${role}`);
            await tx.unsafe(call);
          });
        } catch (e) {
          denied = /permission denied/.test(String(e));
        }
        assert(denied, `${role} should be denied`);
      }
      await deliver("checkout.session.completed", { id: "cs_l", mode: "payment", payment_status: "paid", metadata: {}, amount_total: 1 });
      const rows = await sql.begin(async (tx) => {
        await tx.unsafe(`set local role ${role}`);
        return await tx.unsafe("select * from payment_reviews");
      });
      assertEquals(rows.length, 0, `${role} must not see payment_reviews`);
      for (const t of ["payment_refunds", "payment_disputes"]) {
        const r2 = await sql.begin(async (tx) => {
          await tx.unsafe(`set local role ${role}`);
          return await tx.unsafe(`select * from ${t}`);
        });
        assertEquals(r2.length, 0, `${role} must not see ${t}`);
      }
    }
  },
});

Deno.test({
  name: "S2 a customer reads only their own grants and carts",
  ...opts,
  fn: async () => {
    await reset();
    await bought("EN");
    const rows = await sql.begin(async (tx) => {
      await tx.unsafe("set local role authenticated");
      await tx.unsafe(`set local request.jwt.claim.sub = '${U2}'`);
      return [await tx.unsafe("select * from order_grants"), await tx.unsafe("select * from checkout_carts")];
    });
    assertEquals([rows[0].length, rows[1].length], [0, 0]);
  },
});

// ------------------------------------------------------------------ Phase 1 review fixes
/** Checkout, then deliver the given early events, then the purchase event. */
async function earlyThenPurchase(events: [string, Record<string, unknown>][], pi: string) {
  const s = await paidSession([{ kind: "v", id: "fall", lang: "EN" }], "token-u1", pi);
  for (const [type, obj] of events) assertEquals((await deliver(type, obj)).status, 200);
  assertEquals((await deliver("checkout.session.completed", s)).status, 200);
  return await orderBy(pi);
}

Deno.test({
  name: "30 full refund that arrives BEFORE the purchase event: no access once the purchase lands",
  ...opts,
  fn: async () => {
    await reset();
    const o = await earlyThenPurchase([["charge.refunded", charge("pi_e30", 5000, 5000, true)]], "pi_e30");
    assertEquals([o.status, o.refunded_cents, await ent(U1, "fall")], ["refunded", 5000, null]);
    assertMatch((await reviews())[0].reason, /applied automatically if the store purchase arrives/);
  },
});

Deno.test({
  name: "31 chargeback opened BEFORE the purchase event: access paused once the purchase lands",
  ...opts,
  fn: async () => {
    await reset();
    const o = await earlyThenPurchase([["charge.dispute.created", dispute("pi_e31", "needs_response")]], "pi_e31");
    const g = (await sql`select status from order_grants where order_id = ${o.id}`)[0].status;
    assertEquals([o.status, g, await ent(U1, "fall")], ["disputed", "paused", null]);
  },
});

Deno.test({
  name: "32 chargeback lost BEFORE the purchase event: access stays removed",
  ...opts,
  fn: async () => {
    await reset();
    const o = await earlyThenPurchase([
      ["charge.dispute.created", dispute("pi_e32", "needs_response")],
      ["charge.dispute.closed", dispute("pi_e32", "lost")],
    ], "pi_e32");
    assertEquals([o.status, await ent(U1, "fall")], ["dispute_lost", null]);
  },
});

Deno.test({
  name: "33 duplicate and out-of-order early events never restore access wrongly",
  ...opts,
  fn: async () => {
    await reset();
    // Same dispute: final 'lost' first, then a late 'open', then a duplicate of the refund, all before the purchase.
    const o = await earlyThenPurchase([
      ["charge.dispute.closed", dispute("pi_e33", "lost")],
      ["charge.dispute.created", dispute("pi_e33", "needs_response")],
      ["charge.refunded", charge("pi_e33", 5000, 2000)],
      ["charge.refunded", charge("pi_e33", 5000, 1000)],
    ], "pi_e33");
    assertEquals([o.status, o.refunded_cents, await ent(U1, "fall")], ["dispute_lost", 2000, null]);
    // The purchase event delivered again (a retry with a new event id) still grants nothing.
    const s2 = {
      id: o.stripe_session_id,
      mode: "payment",
      payment_status: "paid",
      metadata: { cart_id: o.cart_id, user_id: U1 },
      amount_total: 5000,
      currency: "usd",
      payment_intent: "pi_e33",
    };
    assertEquals((await deliver("checkout.session.completed", s2)).status, 200);
    assertEquals([(await orders()).length, await ent(U1, "fall")], [1, null]);
  },
});

Deno.test({
  name: "34 two disputes on one payment: a stale 'won' for one never unpauses the other",
  ...opts,
  fn: async () => {
    await reset();
    const pi = await bought("EN");
    await deliver("charge.dispute.created", dispute(pi, "needs_response", "dp_A"));
    await deliver("charge.dispute.created", dispute(pi, "needs_response", "dp_B"));
    await deliver("charge.dispute.closed", dispute(pi, "won", "dp_A")); // A won, B still open
    assertEquals([(await orderBy(pi)).dispute_status, await ent(U1, "fall")], ["open", null]);
    await deliver("charge.dispute.created", dispute(pi, "needs_response", "dp_A")); // stale event for A
    assertEquals((await sql`select status from payment_disputes where dispute_id = 'dp_A'`)[0].status, "won");
    await deliver("charge.dispute.closed", dispute(pi, "lost", "dp_B")); // B lost
    await deliver("charge.dispute.closed", dispute(pi, "won", "dp_A")); // A won again (duplicate outcome)
    assertEquals([(await orderBy(pi)).dispute_status, await ent(U1, "fall")], ["lost", null]);
  },
});

Deno.test({
  name: "35 two disputes both won: access restored",
  ...opts,
  fn: async () => {
    await reset();
    const pi = await bought("EN");
    await deliver("charge.dispute.created", dispute(pi, "needs_response", "dp_A"));
    await deliver("charge.dispute.created", dispute(pi, "needs_response", "dp_B"));
    await deliver("charge.dispute.closed", dispute(pi, "won", "dp_B"));
    assertEquals(await ent(U1, "fall"), null);
    await deliver("charge.dispute.closed", dispute(pi, "won", "dp_A"));
    assertEquals([(await orderBy(pi)).status, await ent(U1, "fall")], ["paid", "EN"]);
  },
});

Deno.test({
  name: "36 video-access database read error returns 500, not 'not found' or 'no access', and logs it",
  ...opts,
  fn: async () => {
    await reset();
    const logged: string[] = [];
    for (const m of ["getProduct", "getMedia", "getEntitlement"] as const) {
      const h = createVideoHandler({
        store: failing(dbVideoStore, m),
        site: "https://gcsafetygroup.com",
        sign: async () => "x",
        log: (msg) => logged.push(msg),
      });
      const res = await h(
        new Request("http://local/video-access", {
          method: "POST",
          body: JSON.stringify({ productId: "fall", lang: "EN", mode: "full" }),
          headers: { Authorization: "Bearer token-u1" },
        }),
      );
      assertEquals(res.status, 500, m);
    }
    assertEquals(logged.length, 3);
  },
});

Deno.test({
  name: "37 test cleanup refuses any folder it did not create",
  ...opts,
  fn: async () => {
    const stop = async (dir: string) =>
      (await new Deno.Command("bash", { args: [new URL("./db.sh", import.meta.url).pathname, "stop", dir], stderr: "piped" }).output()).code;
    const decoy = await Deno.makeTempDir({ prefix: "gcs-pgtest-decoy" });
    const lookalike = "/tmp/gcs-pgtest.ABCDEF";
    await Deno.mkdir(lookalike, { recursive: true });
    try {
      assertEquals(await stop(decoy), 1);
      assertEquals(await stop(lookalike), 1); // right name, no marker
      assertEquals(await stop("/"), 1);
      assertEquals(await stop(""), 1);
      assert((await Deno.stat(decoy)).isDirectory);
      assert((await Deno.stat(lookalike)).isDirectory);
    } finally {
      await Deno.remove(decoy, { recursive: true });
      await Deno.remove(lookalike, { recursive: true });
    }
  },
});

Deno.test({
  name: "zz close database",
  ...opts,
  fn: async () => {
    await sql.end();
  },
});
