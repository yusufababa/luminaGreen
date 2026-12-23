-- Lumina Green 360 product catalogue. Run in your project's Supabase SQL Editor.
-- This script preserves existing product records and does not grant admin access.
begin;

create table if not exists public.catalog_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.catalog_admins enable row level security;
revoke all on public.catalog_admins from public, anon, authenticated;

-- Membership can only be provisioned by the project owner through trusted SQL.
-- An authenticated user cannot add themselves or change another user's role.
create or replace function public.is_catalog_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.catalog_admins where user_id = (select auth.uid())
  );
$$;
revoke all on function public.is_catalog_admin() from public, anon, authenticated;
grant execute on function public.is_catalog_admin() to authenticated;

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  price_kobo bigint not null check (price_kobo > 0 and price_kobo <= 100000000000),
  category text not null check (category in ('Cleaning', 'Waste & bins', 'Safety')),
  image_url text not null check (
    char_length(image_url) between 1 and 2048
    and (image_url like '/products/%' or image_url like 'https://%')
  ),
  image_alt text not null check (char_length(btrim(image_alt)) between 1 and 240),
  is_active boolean not null default true,
  sort_order integer not null default 0 check (sort_order between 0 and 1000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.catalog_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  sort_order integer not null default 0 check (sort_order between 0 and 1000000),
  created_at timestamptz not null default now(),
  constraint catalog_categories_name_unique unique (name)
);
create index if not exists catalog_categories_order_idx
  on public.catalog_categories (sort_order, name);
alter table public.catalog_categories enable row level security;
revoke all on public.catalog_categories from public, anon, authenticated;
grant select on public.catalog_categories to anon;
grant select, insert, update, delete on public.catalog_categories to authenticated;
create unique index if not exists catalog_categories_name_lower_unique
  on public.catalog_categories (lower(btrim(name)));

alter table public.products drop constraint if exists products_category_check;
alter table public.products
  add constraint products_category_check
  check (char_length(btrim(category)) between 1 and 60);

insert into public.catalog_categories (name, sort_order)
values
  ('Cleaning', 0),
  ('Waste & bins', 10),
  ('Safety', 20)
on conflict (name) do nothing;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'catalog_categories' and policyname = 'lumina_public_categories') then
    create policy lumina_public_categories on public.catalog_categories for select
      to anon, authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'catalog_categories' and policyname = 'lumina_admin_insert_categories') then
    create policy lumina_admin_insert_categories on public.catalog_categories for insert
      to authenticated with check ((select public.is_catalog_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'catalog_categories' and policyname = 'lumina_admin_update_categories') then
    create policy lumina_admin_update_categories on public.catalog_categories for update
      to authenticated using ((select public.is_catalog_admin())) with check ((select public.is_catalog_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'catalog_categories' and policyname = 'lumina_admin_delete_categories') then
    create policy lumina_admin_delete_categories on public.catalog_categories for delete
      to authenticated using ((select public.is_catalog_admin()));
  end if;
end;
$$;
create index if not exists products_catalog_order_idx on public.products (is_active, sort_order, created_at, id);

create or replace function public.update_product_timestamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.update_product_timestamp() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'lumina_product_updated_at' and tgrelid = 'public.products'::regclass) then
    create trigger lumina_product_updated_at before update on public.products
      for each row execute function public.update_product_timestamp();
  end if;
end;
$$;

alter table public.products enable row level security;
revoke all on public.products from public, anon, authenticated;
grant select on public.products to anon;
grant select, insert, update, delete on public.products to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'products' and policyname = 'lumina_public_visible_products') then
    create policy lumina_public_visible_products on public.products for select
      to anon, authenticated using (is_active = true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'products' and policyname = 'lumina_admin_select_products') then
    create policy lumina_admin_select_products on public.products for select
      to authenticated using ((select public.is_catalog_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'products' and policyname = 'lumina_admin_insert_products') then
    create policy lumina_admin_insert_products on public.products for insert
      to authenticated with check ((select public.is_catalog_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'products' and policyname = 'lumina_admin_update_products') then
    create policy lumina_admin_update_products on public.products for update
      to authenticated using ((select public.is_catalog_admin())) with check ((select public.is_catalog_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'products' and policyname = 'lumina_admin_delete_products') then
    create policy lumina_admin_delete_products on public.products for delete
      to authenticated using ((select public.is_catalog_admin()));
  end if;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 3145728, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- The bucket is public for storefront/WhatsApp pictures. Uploads and management
-- are admin-only. Public image URLs are not a place to store private documents.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'lumina_admin_read_images') then
    create policy lumina_admin_read_images on storage.objects for select to authenticated
      using (bucket_id = 'product-images' and (select public.is_catalog_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'lumina_admin_upload_images') then
    create policy lumina_admin_upload_images on storage.objects for insert to authenticated
      with check (bucket_id = 'product-images' and (select public.is_catalog_admin())
        and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'lumina_admin_update_images') then
    create policy lumina_admin_update_images on storage.objects for update to authenticated
      using (bucket_id = 'product-images' and (select public.is_catalog_admin()))
      with check (bucket_id = 'product-images' and (select public.is_catalog_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'lumina_admin_delete_images') then
    create policy lumina_admin_delete_images on storage.objects for delete to authenticated
      using (bucket_id = 'product-images' and (select public.is_catalog_admin()));
  end if;
end;
$$;

-- Track the initial import so rerunning setup neither overwrites edits nor
-- resurrects products that an administrator deliberately deleted later.
create table if not exists public.catalog_migrations (
  version text primary key,
  applied_at timestamptz not null default now()
);
alter table public.catalog_migrations enable row level security;
revoke all on public.catalog_migrations from public, anon, authenticated;

with first_import as (
  insert into public.catalog_migrations (version) values ('initial-products-v1')
  on conflict (version) do nothing
  returning version
)
insert into public.products (id, name, price_kobo, category, image_url, image_alt, sort_order)
select seed.id::uuid, seed.name, seed.price_kobo, seed.category, seed.image_url, seed.image_alt, seed.sort_order
from (values
  ('00000000-0000-4000-8000-000000000001', 'Scrubbing Set', 600000, 'Cleaning', '/products/scrubbing.jpg', 'Lumina Green scrubbing set with cleaner, gloves, scrubber and pads', 0),
  ('00000000-0000-4000-8000-000000000002', 'Lumina Toilet & Tile Cleaner', 350000, 'Cleaning', '/products/lumina-toilet-cleaner.jpeg', 'Lumina Green toilet and tile cleaner bottles', 10),
  ('00000000-0000-4000-8000-000000000003', 'Reusable Gloves', 250000, 'Safety', '/products/reusable-cleaning-gloves.webp', 'A pair of yellow reusable rubber cleaning gloves', 20),
  ('00000000-0000-4000-8000-000000000004', 'Blue Spin Mop Set', 2500000, 'Cleaning', '/products/blue-spin-mop.png', 'Blue spin mop and bucket set', 30),
  ('00000000-0000-4000-8000-000000000005', 'Outdoor Wheelie Bin', 7500000, 'Waste & bins', '/products/wheelie-bins.png', 'Green, red, yellow and black wheelie bins', 40),
  ('00000000-0000-4000-8000-000000000006', 'Red Spin Mop Set', 2500000, 'Cleaning', '/products/red-spin-mop.png', 'Red spin mop and bucket set', 50),
  ('00000000-0000-4000-8000-000000000007', 'Disposable Latex Gloves', 500000, 'Safety', '/products/disposable-gloves.png', 'Box of white disposable latex gloves', 60),
  ('00000000-0000-4000-8000-000000000008', 'Heavy-Duty Refuse Sacks', 150000, 'Waste & bins', '/products/refuse-sacks.png', 'Three rolls of heavy-duty black refuse sacks', 70),
  ('00000000-0000-4000-8000-000000000009', 'Safety Rain Boots', 3200000, 'Safety', '/products/safety-boots.jpeg', 'Pair of black safety rain boots', 80),
  ('00000000-0000-4000-8000-000000000010', 'Protective Safety Helmet', 900000, 'Safety', '/products/safety-helmet.jpeg', 'Blue protective safety helmet', 90)
) as seed(id, name, price_kobo, category, image_url, image_alt, sort_order)
cross join first_import
where true
on conflict (id) do nothing;

notify pgrst, 'reload schema';
commit;

-- NEXT: In Authentication > Users, create your admin with a strong password.
-- Copy that user's UUID and run the following separately, replacing the value:
-- insert into public.catalog_admins (user_id)
-- values ('PASTE-AUTH-USER-UUID-HERE'::uuid)
-- on conflict (user_id) do nothing;
