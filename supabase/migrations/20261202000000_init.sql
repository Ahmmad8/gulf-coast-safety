-- Gulf Coast Safety Solutions marketplace schema.
-- Prices live here, never in the browser. Paid video IDs live in product_media,
-- which only the server (service role) can read.

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text,
  company text,
  language text not null default 'EN' check (language in ('EN','ES')),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.products (
  id text primary key,
  status text not null default 'planned' check (status in ('planned','in_production','live','hidden')),
  title_en text not null,
  title_es text,
  hazard text,
  industries text[] not null default '{}',
  minutes int,
  standard text,
  summary_en text,
  summary_es text,
  objectives_en text[] not null default '{}',
  objectives_es text[] not null default '{}',
  price_cents int not null default 5000 check (price_cents >= 0),
  subscription_eligible boolean not null default true,
  thumbnail_url text,
  updated_at timestamptz not null default now()
);

create table public.product_media (
  product_id text not null references public.products(id) on delete cascade,
  lang text not null check (lang in ('EN','ES')),
  bunny_video_id text,
  bunny_preview_id text,
  primary key (product_id, lang)
);

create table public.bundles (
  id text primary key,
  title_en text not null,
  title_es text,
  product_ids text[] not null,
  price_cents int not null check (price_cents >= 0),
  active boolean not null default true
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  stripe_session_id text unique not null,
  stripe_payment_intent text,
  amount_cents int not null,
  currency text not null default 'usd',
  status text not null default 'paid',
  items jsonb not null,
  created_at timestamptz not null default now()
);

create table public.entitlements (
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id text not null references public.products(id),
  lang text not null check (lang in ('EN','ES','BOTH')),
  order_id uuid references public.orders(id),
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table public.subscriptions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text unique,
  plan text,
  status text not null,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

create table public.webhook_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);

-- New sign ups get a profile row automatically.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'name', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.product_media enable row level security;
alter table public.bundles enable row level security;
alter table public.orders enable row level security;
alter table public.entitlements enable row level security;
alter table public.subscriptions enable row level security;
alter table public.webhook_events enable row level security;

-- Catalog: anyone can read what is not hidden; only admins write.
create policy products_read on public.products for select using (status <> 'hidden' or public.is_admin());
create policy products_admin on public.products for all using (public.is_admin()) with check (public.is_admin());
create policy bundles_read on public.bundles for select using (active or public.is_admin());
create policy bundles_admin on public.bundles for all using (public.is_admin()) with check (public.is_admin());
-- product_media: admins only from the browser; the video-access function uses the service role.
create policy media_admin on public.product_media for all using (public.is_admin()) with check (public.is_admin());

-- A customer sees only their own rows; admins see everything. Writes come from the server only.
create policy profiles_self_read on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profiles_self_update on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid() and is_admin = (select p.is_admin from public.profiles p where p.id = auth.uid()));
create policy orders_read on public.orders for select using (user_id = auth.uid() or public.is_admin());
create policy entitlements_read on public.entitlements for select using (user_id = auth.uid() or public.is_admin());
create policy subscriptions_read on public.subscriptions for select using (user_id = auth.uid() or public.is_admin());
