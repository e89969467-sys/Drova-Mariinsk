-- Run this once in Supabase Dashboard -> SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.site_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.products (
  id text primary key,
  name text not null,
  tag text not null default '',
  description text not null default '',
  price integer not null default 0 check (price >= 0),
  images text[] not null default '{}',
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.site_admins enable row level security;
alter table public.products enable row level security;

drop policy if exists "admin can read own allowlist record" on public.site_admins;
create policy "admin can read own allowlist record" on public.site_admins
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "public can read products" on public.products;
create policy "public can read products" on public.products
  for select to anon, authenticated using (true);

drop policy if exists "allowlisted admin can manage products" on public.products;
create policy "allowlisted admin can manage products" on public.products
  for all to authenticated
  using (exists (select 1 from public.site_admins where user_id = (select auth.uid())))
  with check (exists (select 1 from public.site_admins where user_id = (select auth.uid())));

insert into public.products (id, name, tag, description, price, images, sort_order)
values
  ('kamaz-bereza', 'КамАЗ берёзовых дров', 'БЕРЁЗА · БОЛЬШОЙ ОБЪЁМ', 'Берёзовые дрова с доставкой по Мариинску. Удобно запастись на сезон.', 19000, array['https://e89969467-sys.github.io/Drova-Mariinsk/assets/drova-hvoya-1.jpg'], 0),
  ('gazel-bereza', 'Газель берёзовых дров', 'БЕРЁЗА · ПО ГОРОДУ', 'Компактная доставка берёзовых дров для дома, дачи или бани.', 8000, array['https://e89969467-sys.github.io/Drova-Mariinsk/assets/drova-hvoya-2.jpg'], 1),
  ('gazel-hvoya', 'Хвойные дрова', 'ХВОЙНЫЕ · ПО ГОРОДУ', 'Хвойные дрова с доставкой. Позвоните, чтобы уточнить удобный объём.', 6000, array['https://e89969467-sys.github.io/Drova-Mariinsk/assets/drova-hvoya-1.jpg', 'https://e89969467-sys.github.io/Drova-Mariinsk/assets/drova-hvoya-2.jpg', 'https://e89969467-sys.github.io/Drova-Mariinsk/assets/drova-hvoya-3.jpg'], 2)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 8388608;

drop policy if exists "public can view product photos" on storage.objects;
create policy "public can view product photos" on storage.objects
  for select to anon, authenticated using (bucket_id = 'product-images');

drop policy if exists "allowlisted admin can upload product photos" on storage.objects;
create policy "allowlisted admin can upload product photos" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'product-images'
    and exists (select 1 from public.site_admins where user_id = (select auth.uid()))
  );

alter table public.products replica identity full;
do $$
begin
  alter publication supabase_realtime add table public.products;
exception when duplicate_object then null;
end $$;
