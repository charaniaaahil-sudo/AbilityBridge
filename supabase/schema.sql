-- Run this entire file in Supabase Dashboard > SQL Editor > New query.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  city text,
  bio text,
  account_type text not null default 'buyer' check (account_type in ('buyer','seller','admin')),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, account_type)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), case when new.raw_user_meta_data->>'account_type' = 'seller' then 'seller' else 'buyer' end)
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

create table if not exists public.service_catalog (
  id bigint generated always as identity primary key,
  title text not null unique,
  category text not null check (category in ('Graphic Designing','Logo Designing','Web Developing','Video Editing')),
  description text not null,
  price_pkr integer not null check (price_pkr > 0),
  price_unit text not null default 'per project',
  turnaround text,
  active boolean not null default true,
  sort_order integer not null default 0
);

insert into public.service_catalog(title,category,description,price_pkr,price_unit,turnaround,sort_order) values
('Social media post design','Graphic Designing','One custom social media post design. Includes JPG/PNG export and one revision.',800,'per design','2–3 days',1),
('Flyer or poster design','Graphic Designing','One clean flyer or poster design, print-ready PDF and web JPG. Includes one revision.',1500,'per design','2–3 days',2),
('Business card design','Graphic Designing','Front and back business card layout with print-ready PDF.',1800,'per design','2–3 days',3),
('Basic logo package','Logo Designing','Two initial concepts, two revision rounds and final PNG/JPG/PDF files.',3000,'per project','3–5 days',1),
('Logo plus brand starter','Logo Designing','Logo, colour palette, typography suggestions and simple brand usage sheet.',5500,'per project','5–7 days',2),
('Single-page landing website','Web Developing','Responsive one-page informational website. Hosting, domain and paid third-party tools are not included.',15000,'per project','5–7 days',1),
('Small business website','Web Developing','Up to five informational pages with responsive layout and contact form. Hosting and domain billed separately.',30000,'per project','10–14 days',2),
('Short video or reel edit','Video Editing','Edit one supplied clip up to 60 seconds with cuts, captions and background music supplied/licensed by client.',1500,'per video','2–3 days',1),
('YouTube video edit','Video Editing','Basic edit of supplied footage up to 5 minutes, with cuts, titles and audio balancing.',3500,'per video','3–5 days',2)
on conflict do nothing;

create table if not exists public.service_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  service_id bigint not null references public.service_catalog(id),
  requirements text not null check (char_length(requirements) between 5 and 3000),
  starting_price_pkr integer not null,
  status text not null default 'new' check (status in ('new','contacted','quoted','accepted','completed','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  description text not null check (char_length(description) between 5 and 3000),
  category text not null check (category in ('product','service','performance')),
  price numeric(12,2) not null default 0 check (price >= 0),
  price_unit text not null default 'per project',
  image_url text,
  city text,
  status text not null default 'active' check (status in ('active','paused','removed')),
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles(id),
  seller_id uuid not null references public.profiles(id),
  listing_id uuid not null references public.listings(id),
  quantity integer not null default 1 check (quantity > 0),
  total_price numeric(12,2) not null check (total_price >= 0),
  requirements text,
  status text not null default 'requested' check (status in ('requested','accepted','in_progress','completed','cancelled')),
  created_at timestamptz not null default now()
);

create index if not exists listings_category_status_idx on public.listings(category,status);
create index if not exists listings_owner_idx on public.listings(owner_id);
create index if not exists orders_buyer_idx on public.orders(buyer_id);
create index if not exists orders_seller_idx on public.orders(seller_id);

-- RLS is enabled. The Express API uses server-side credentials and checks user identity/ownership.
alter table public.profiles enable row level security;
alter table public.service_catalog enable row level security;
alter table public.listings enable row level security;
alter table public.service_requests enable row level security;
alter table public.orders enable row level security;

drop policy if exists "Public can read active service catalogue" on public.service_catalog;
create policy "Public can read active service catalogue" on public.service_catalog for select using (active = true);
drop policy if exists "Public can read active listings" on public.listings;
create policy "Public can read active listings" on public.listings for select using (status = 'active');
drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile" on public.profiles for select to authenticated using (auth.uid() = id);
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
drop policy if exists "Users can read own service requests" on public.service_requests;
create policy "Users can read own service requests" on public.service_requests for select to authenticated using (auth.uid() = customer_id);
drop policy if exists "Users can read their orders" on public.orders;
create policy "Users can read their orders" on public.orders for select to authenticated using (auth.uid() = buyer_id or auth.uid() = seller_id);

-- Security: users may only edit these profile columns (so nobody can make themselves 'admin').
revoke update on public.profiles from authenticated, anon;
grant update (full_name, phone, city, bio) on public.profiles to authenticated;
