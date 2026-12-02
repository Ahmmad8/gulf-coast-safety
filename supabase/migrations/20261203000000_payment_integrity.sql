-- Phase 1: payment integrity. See DECISIONS.md D5 for the reasoning.
--
-- R2  checkout_carts: the full cart is stored here; Stripe metadata carries only its id.
-- R1  payment_reviews: payments the website cannot fulfill are recorded for the owner.
-- R3  order_grants + order payment state: refunds and disputes change access per purchase.
-- R10 record_marketplace_purchase and apply_payment_state run as single transactions,
--     so an order, its grants and the customer's entitlements succeed or fail together.
--
-- Not applied to production. Production migration needs separate owner approval.

-- ---------------------------------------------------------------- R2: server-side cart
create table public.checkout_carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 50),
  amount_cents int not null check (amount_cents > 0),
  currency text not null default 'usd',
  status text not null default 'open' check (status in ('open', 'paid')),
  stripe_session_id text unique,
  created_at timestamptz not null default now()
);
alter table public.checkout_carts enable row level security;
create policy carts_read on public.checkout_carts for select using (user_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------- R3: order payment state
alter table public.orders
  add column cart_id uuid references public.checkout_carts(id),
  -- Summary columns, always derived from payment_refunds and payment_disputes by sync_order_access.
  add column refunded_cents int not null default 0 check (refunded_cents >= 0),
  add column dispute_status text check (dispute_status in ('open', 'won', 'lost'));
alter table public.orders
  add constraint orders_status_check
  check (status in ('paid', 'partially_refunded', 'refunded', 'disputed', 'dispute_lost'));
create index orders_payment_intent_idx on public.orders (stripe_payment_intent);

-- Refund and dispute FACTS, stored by Stripe payment id whether or not the order exists yet.
-- An event that arrives before its purchase event is therefore applied when the purchase lands
-- (Phase 1 review, finding 1). Each dispute has its own row, so a stale event for one dispute
-- can never change another dispute's state (finding 3).
create table public.payment_refunds (
  payment_intent text primary key,
  refunded_cents int not null check (refunded_cents >= 0), -- Stripe's cumulative amount_refunded; never lowered
  updated_at timestamptz not null default now()
);
create table public.payment_disputes (
  dispute_id text primary key,
  payment_intent text not null,
  status text not null check (status in ('open', 'won', 'lost')), -- a final won or lost is never replaced
  updated_at timestamptz not null default now()
);
create index payment_disputes_payment_intent_idx on public.payment_disputes (payment_intent);
alter table public.payment_refunds enable row level security;
alter table public.payment_disputes enable row level security;
create policy refunds_admin on public.payment_refunds for all using (public.is_admin()) with check (public.is_admin());
create policy disputes_admin on public.payment_disputes for all using (public.is_admin()) with check (public.is_admin());

-- One row per product per order. Access is the sum of a customer's active grants,
-- so refunding one purchase never removes access bought in a different purchase.
create table public.order_grants (
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id text not null references public.products(id),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lang text not null check (lang in ('EN', 'ES', 'BOTH')),
  status text not null default 'active' check (status in ('active', 'paused', 'revoked')),
  updated_at timestamptz not null default now(),
  primary key (order_id, product_id)
);
create index order_grants_user_product_idx on public.order_grants (user_id, product_id);
alter table public.order_grants enable row level security;
create policy grants_read on public.order_grants for select using (user_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------- R1: owner review queue
-- The owner reviews these rows in the Supabase Table Editor.
create table public.payment_reviews (
  id uuid primary key default gen_random_uuid(),
  stripe_event_id text not null unique,
  event_type text not null,
  kind text not null check (kind in ('non_marketplace', 'marketplace_exception')),
  reason text not null,
  stripe_object_id text,
  amount_cents int,
  currency text,
  customer_email text,
  details jsonb not null default '{}'::jsonb,
  review_status text not null default 'open' check (review_status in ('open', 'resolved')),
  created_at timestamptz not null default now()
);
alter table public.payment_reviews enable row level security;
create policy reviews_admin on public.payment_reviews for all using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------- helpers
create function public.merge_lang(a text, b text) returns text
language sql immutable as $$
  select case when a is null then b when b is null or a = b then a else 'BOTH' end
$$;

-- Rebuilds one customer's entitlement for one product from their active grants.
-- video-access and the account page keep reading entitlements, unchanged.
create function public.refresh_entitlement(p_user uuid, p_product text) returns void
language plpgsql security definer set search_path = public as $$
declare v_lang text; v_order uuid;
begin
  select case
           when bool_or(lang = 'BOTH') or (bool_or(lang = 'EN') and bool_or(lang = 'ES')) then 'BOTH'
           when bool_or(lang = 'EN') then 'EN'
           when bool_or(lang = 'ES') then 'ES'
         end,
         (array_agg(order_id order by updated_at desc))[1]
    into v_lang, v_order
    from public.order_grants
   where user_id = p_user and product_id = p_product and status = 'active';

  if v_lang is null then
    delete from public.entitlements where user_id = p_user and product_id = p_product;
  else
    insert into public.entitlements (user_id, product_id, lang, order_id)
    values (p_user, p_product, v_lang, v_order)
    on conflict (user_id, product_id) do update set lang = excluded.lang, order_id = excluded.order_id;
  end if;
end $$;

-- What access an order's grants should have, from its payment state.
create function public.order_access(p_amount int, p_refunded int, p_dispute text) returns text
language sql immutable as $$
  select case
           when p_refunded >= p_amount or p_dispute = 'lost' then 'revoked'
           when p_dispute = 'open' then 'paused'
           else 'active'
         end
$$;

create function public.order_status(p_amount int, p_refunded int, p_dispute text) returns text
language sql immutable as $$
  select case
           when p_dispute = 'lost' then 'dispute_lost'
           when p_dispute = 'open' then 'disputed'
           when p_refunded >= p_amount then 'refunded'
           when p_refunded > 0 then 'partially_refunded'
           else 'paid'
         end
$$;

-- Works out an order's payment state from the stored facts, applies it to the order's grants
-- and refreshes the affected entitlements. Dispute rule across all disputes on the payment:
-- any lost -> lost; else any open -> open; else any won -> won; else none.
create function public.sync_order_access(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o record; g record; v_refunded int; v_dispute text;
begin
  select * into o from public.orders where id = p_order;
  select coalesce((select refunded_cents from public.payment_refunds where payment_intent = o.stripe_payment_intent), 0)
    into v_refunded;
  select case
           when bool_or(status = 'lost') then 'lost'
           when bool_or(status = 'open') then 'open'
           when bool_or(status = 'won') then 'won'
         end
    into v_dispute
    from public.payment_disputes where payment_intent = o.stripe_payment_intent;
  update public.orders
     set refunded_cents = v_refunded, dispute_status = v_dispute,
         status = public.order_status(o.amount_cents, v_refunded, v_dispute)
   where id = p_order;
  update public.order_grants
     set status = public.order_access(o.amount_cents, v_refunded, v_dispute), updated_at = now()
   where order_id = p_order;
  for g in select user_id, product_id from public.order_grants where order_id = p_order loop
    perform public.refresh_entitlement(g.user_id, g.product_id);
  end loop;
end $$;

-- ---------------------------------------------------------------- purchase (R1 case B, R2, R10)
-- Returns {"result":"ok","order_id":...} or {"result":"exception","reason":...}.
-- An exception writes nothing; the caller records it in payment_reviews.
-- Any database error rolls the whole purchase back, so the webhook returns 500 and Stripe retries.
create function public.record_marketplace_purchase(
  p_cart uuid, p_user uuid, p_session text, p_payment_intent text, p_amount int, p_currency text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c record; it jsonb; ids text[]; pid text; v_order uuid;
  wanted jsonb := '{}'::jsonb;
begin
  -- Same per-payment lock as apply_payment_state, so a refund or dispute arriving at the same
  -- moment as the purchase is either seen by this sync or applies itself to the new order.
  if p_payment_intent is not null then
    perform pg_advisory_xact_lock(hashtextextended('gcs-payment:' || p_payment_intent, 0));
  end if;
  select * into c from public.checkout_carts where id = p_cart for update;
  if not found then return jsonb_build_object('result', 'exception', 'reason', 'cart_not_found'); end if;
  if p_user is null or c.user_id <> p_user then
    return jsonb_build_object('result', 'exception', 'reason', 'account_mismatch');
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    return jsonb_build_object('result', 'exception', 'reason', 'account_missing');
  end if;
  if p_amount is distinct from c.amount_cents then
    return jsonb_build_object('result', 'exception', 'reason', 'amount_mismatch');
  end if;

  -- Resolve every product before writing anything.
  for it in select * from jsonb_array_elements(c.items) loop
    if it->>'kind' = 'b' then
      select product_ids into ids from public.bundles where id = it->>'id';
      if ids is null then return jsonb_build_object('result', 'exception', 'reason', 'bundle_missing'); end if;
    else
      ids := array[it->>'id'];
    end if;
    foreach pid in array ids loop
      if not exists (select 1 from public.products where id = pid) then
        return jsonb_build_object('result', 'exception', 'reason', 'product_missing');
      end if;
      wanted := jsonb_set(wanted, array[pid], to_jsonb(public.merge_lang(wanted->>pid, it->>'lang')));
    end loop;
    ids := null;
  end loop;

  insert into public.orders (user_id, stripe_session_id, stripe_payment_intent, amount_cents, currency, status, items, cart_id)
  values (p_user, p_session, p_payment_intent, p_amount, coalesce(p_currency, 'usd'), 'paid', c.items, p_cart)
  on conflict (stripe_session_id) do update
     set stripe_payment_intent = coalesce(public.orders.stripe_payment_intent, excluded.stripe_payment_intent)
  returning id into v_order;

  insert into public.order_grants (order_id, product_id, user_id, lang)
  select v_order, key, p_user, value #>> '{}' from jsonb_each(wanted)
  on conflict (order_id, product_id) do nothing;

  update public.checkout_carts set status = 'paid', stripe_session_id = coalesce(stripe_session_id, p_session) where id = p_cart;

  -- Applies refund and dispute facts already stored for this payment, including events that
  -- arrived before this purchase event (tests 30 to 33).
  perform public.sync_order_access(v_order);
  return jsonb_build_object('result', 'ok', 'order_id', v_order);
end $$;

-- ---------------------------------------------------------------- refunds and disputes (R3)
-- Records a refund or dispute fact for a Stripe payment, then updates the order if it exists.
-- p_refunded: Stripe's cumulative amount_refunded. The stored value never goes down, so an
--             older refund event cannot undo a newer one.
-- p_dispute:  'open', 'won' or 'lost' for dispute p_dispute_id. A dispute that already reached
--             won or lost keeps that outcome; a late event for it changes nothing.
-- Returns {"result":"ok"} when an order exists, or {"result":"no_order"}: the fact is still saved
-- and is applied automatically if the store purchase arrives later.
create function public.apply_payment_state(
  p_payment_intent text, p_refunded int, p_dispute_id text, p_dispute text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_order uuid;
begin
  if p_payment_intent is null then return jsonb_build_object('result', 'no_order'); end if;
  perform pg_advisory_xact_lock(hashtextextended('gcs-payment:' || p_payment_intent, 0));

  if p_refunded is not null then
    insert into public.payment_refunds (payment_intent, refunded_cents) values (p_payment_intent, p_refunded)
    on conflict (payment_intent) do update
       set refunded_cents = greatest(public.payment_refunds.refunded_cents, excluded.refunded_cents), updated_at = now();
  end if;

  if p_dispute is not null then
    if p_dispute_id is null then raise exception 'dispute event without a dispute id'; end if;
    insert into public.payment_disputes (dispute_id, payment_intent, status) values (p_dispute_id, p_payment_intent, p_dispute)
    on conflict (dispute_id) do update
       set status = case when public.payment_disputes.status in ('won', 'lost') then public.payment_disputes.status
                         else excluded.status end,
           updated_at = now();
  end if;

  select id into v_order from public.orders where stripe_payment_intent = p_payment_intent limit 1;
  if v_order is null then return jsonb_build_object('result', 'no_order'); end if;
  perform public.sync_order_access(v_order);
  return jsonb_build_object('result', 'ok', 'order_id', v_order);
end $$;

-- ---------------------------------------------------------------- lock the functions down
-- Only the server (service role) may call these. Without this, anyone with the public key
-- could call them through the API.
revoke execute on function public.refresh_entitlement(uuid, text) from public, anon, authenticated;
revoke execute on function public.sync_order_access(uuid) from public, anon, authenticated;
revoke execute on function public.record_marketplace_purchase(uuid, uuid, text, text, int, text) from public, anon, authenticated;
revoke execute on function public.apply_payment_state(text, int, text, text) from public, anon, authenticated;
grant execute on function public.refresh_entitlement(uuid, text) to service_role;
grant execute on function public.sync_order_access(uuid) to service_role;
grant execute on function public.record_marketplace_purchase(uuid, uuid, text, text, int, text) to service_role;
grant execute on function public.apply_payment_state(text, int, text, text) to service_role;
