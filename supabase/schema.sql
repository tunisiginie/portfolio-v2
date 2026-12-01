-- FinTrackr / Portfolio Dashboard — Supabase schema
-- Run this in the Supabase SQL Editor (Project → SQL Editor → New query).
-- Idempotent: safe to re-run.

-- =========================================================================
-- PROFILES  (one row per auth user)
-- =========================================================================
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text,
  photo_url    text,
  is_anonymous boolean not null default true,
  created_at   timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Profiles are self-access" on public.profiles;
create policy "Profiles are self-access" on public.profiles
  for all
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Auto-create a profile row whenever an auth user is created.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, is_anonymous)
  values (new.id, new.email, new.is_anonymous)
  on conflict (id) do nothing;

  insert into public.portfolios (user_id)
  values (new.id)
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =========================================================================
-- PORTFOLIOS  (metadata container: name + per-category colors)
-- =========================================================================
create table if not exists public.portfolios (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  name              text not null default 'My Portfolio',
  category_colors   jsonb not null default '{}'::jsonb,
  custom_categories jsonb not null default '[]'::jsonb, -- [{slug,label}] user-added asset types
  category_order    jsonb not null default '[]'::jsonb, -- ordered slug list for section order
  created_at        timestamptz not null default now()
);

-- Idempotent column adds for existing portfolios.
alter table public.portfolios add column if not exists custom_categories jsonb not null default '[]'::jsonb;
alter table public.portfolios add column if not exists category_order jsonb not null default '[]'::jsonb;
-- Monthly income/expense tracker: {monthly_income, monthly_expenses, pay_frequency,
-- account_id, expenses_applied_through, paychecks[]}
alter table public.portfolios add column if not exists cashflow jsonb not null default '{}'::jsonb;

create index if not exists portfolios_user_id_idx on public.portfolios (user_id);

alter table public.portfolios enable row level security;

drop policy if exists "Portfolios are owner-access" on public.portfolios;
create policy "Portfolios are owner-access" on public.portfolios
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =========================================================================
-- ASSETS  (carried over + extended from the original vanilla app)
-- =========================================================================
create table if not exists public.assets (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  portfolio_id     uuid references public.portfolios (id) on delete cascade,
  category         text not null,
  name             text not null,
  group_name       text,                            -- optional folder/account grouping
  ticker           text,
  shares           numeric,
  address          text,                            -- real-estate AVM lookup
  apy              numeric,                          -- optional savings yield (%)
  value            numeric not null default 0,   -- current USD valuation
  cost_basis_total numeric,                       -- for ROI
  pricing_mode     text not null default 'MANUAL',  -- MANUAL | LIVE
  imported_from    text not null default 'manual',  -- manual | screenshot_summary
  currency         text not null default 'USD',
  last_priced_at   timestamptz,                     -- when value was last re-quoted
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Idempotent column adds for databases created before live-pricing was added.
alter table public.assets add column if not exists address text;
alter table public.assets add column if not exists apy numeric;
alter table public.assets add column if not exists last_priced_at timestamptz;
alter table public.assets add column if not exists group_name text;

create index if not exists assets_user_id_idx on public.assets (user_id);

alter table public.assets enable row level security;

-- Strict isolation: a user may only read/write their own rows, and may only
-- insert rows stamped with their own uid (relational integrity, blueprint §5).
drop policy if exists "Assets are owner-access" on public.assets;
create policy "Assets are owner-access" on public.assets
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Keep updated_at fresh.
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists assets_touch_updated_at on public.assets;
create trigger assets_touch_updated_at
  before update on public.assets
  for each row execute function public.touch_updated_at();

-- =========================================================================
-- TRANSACTIONS  (contribution log — when money goes in/out of an asset)
-- Source of truth for cost basis + the value-over-time reconstruction.
-- =========================================================================
create table if not exists public.transactions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  asset_id       uuid not null references public.assets (id) on delete cascade,
  type           text not null default 'buy',     -- buy | sell | deposit | withdraw | valuation (balance snapshot)
  occurred_on    date not null,                   -- when the money moved
  amount         numeric not null default 0,      -- USD cash in (buy/deposit) or out (sell/withdraw)
  shares         numeric,                         -- units acquired/sold (null for manual assets)
  price_per_unit numeric,                         -- optional unit price at the time
  created_at     timestamptz not null default now()
);

create index if not exists transactions_user_id_idx  on public.transactions (user_id);
create index if not exists transactions_asset_id_idx  on public.transactions (asset_id);

alter table public.transactions enable row level security;

drop policy if exists "Transactions are owner-access" on public.transactions;
create policy "Transactions are owner-access" on public.transactions
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =========================================================================
-- PORTFOLIO_VALUE_HISTORY  (cached daily reconstruction of total value)
-- One row per user per day; written by the history rebuild, read by the chart.
-- =========================================================================
create table if not exists public.portfolio_value_history (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  on_date          date not null,
  total_value      numeric not null default 0,
  total_cost_basis numeric not null default 0,
  unique (user_id, on_date)
);

create index if not exists pvh_user_id_idx on public.portfolio_value_history (user_id);

alter table public.portfolio_value_history enable row level security;

drop policy if exists "Value history is owner-access" on public.portfolio_value_history;
create policy "Value history is owner-access" on public.portfolio_value_history
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =========================================================================
-- STORAGE BUCKETS  (avatars + screenshots), scoped to <uid>/ path prefix
-- =========================================================================
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('screenshots', 'screenshots', false)
on conflict (id) do nothing;

drop policy if exists "Avatar read" on storage.objects;
create policy "Avatar read" on storage.objects
  for select using (bucket_id = 'avatars');

drop policy if exists "Avatar write own" on storage.objects;
create policy "Avatar write own" on storage.objects
  for all
  using (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "Screenshot own" on storage.objects;
create policy "Screenshot own" on storage.objects
  for all
  using (
    bucket_id = 'screenshots'
    and auth.uid()::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'screenshots'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
