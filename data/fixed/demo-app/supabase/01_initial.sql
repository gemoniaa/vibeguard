-- VibeGuard demo-app: initial schema
-- BASELINE MISCONFIG #2: RLS is NOT enabled and no policies exist
-- on `profiles` or `invoices`. Any anon-key holder can read/write them.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'user',   -- 'user' | 'admin'
  created_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  customer_name text not null,
  amount_cents integer not null,
  status text not null default 'unpaid',
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price_cents integer not null check (price_cents > 0)
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id),
  quantity integer not null,
  total_cents integer not null,
  created_at timestamptz not null default now()
);

-- Seed products
insert into public.products (name, price_cents) values
  ('Starter Plan', 1900),
  ('Pro Plan', 4900)
on conflict do nothing;

alter table public.profiles enable row level security;
alter table public.invoices enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;

create policy "Users can view own profile" on public.profiles for select using (auth.uid() = id);
create policy "Users can update own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users can insert own profile" on public.profiles for insert with check (auth.uid() = id);

create policy "Users can view own invoices" on public.invoices for select using (auth.uid() = user_id);
create policy "Users can insert own invoices" on public.invoices for insert with check (auth.uid() = user_id);
create policy "Users can update own invoices" on public.invoices for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Anyone can view products" on public.products for select using (true);

create policy "Users can view own orders" on public.orders for select using (auth.uid() = user_id);
create policy "Users can insert own orders" on public.orders for insert with check (auth.uid() = user_id);
create policy "Users can update own orders" on public.orders for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
