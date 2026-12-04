-- =============================================================================
-- TOUT-EN-UN · généré par scripts/build-all-in-one.mjs : ne pas modifier à la main.
-- Contenu : migrations/20261124000100_schema.sql, migrations/20261124000200_security.sql, migrations/20261124000300_orders.sql, migrations/20261124000400_storage_settings.sql, migrations/20261124000500_storage_admin_select.sql, migrations/20261124000600_grants.sql, migrations/20261125000700_dashboard.sql, migrations/20261125000800_mali.sql, migrations/20261125000900_mobile_empire.sql, migrations/20261125001000_facebook.sql, migrations/20261125001100_storefront.sql, migrations/20261125001200_order_history.sql, migrations/20261125001300_repair_requests.sql, migrations/20261125001400_dashboard_repairs.sql, migrations/20261125001500_products_admin.sql, migrations/20261125001600_categories_admin.sql, migrations/20261125001700_promotions.sql, migrations/20261125001800_stock.sql, migrations/20261125001900_customers.sql, migrations/20261125002000_team_roles.sql, migrations/20261126002100_activity_log.sql, migrations/20261126002200_promo_code_attempts.sql, migrations/20261126002300_customer_accounts.sql, migrations/20261126002400_product_reviews.sql, migrations/20261126002500_customer_addresses.sql, migrations/20261128002600_security_hardening.sql, migrations/20261128002700_admin_customer_accounts.sql, migrations/20261128002800_staff_mfa.sql, migrations/20261128002900_staff_session_12h.sql, migrations/20261128003000_order_idempotency.sql, migrations/20261128003100_maintenance.sql, migrations/20261128003200_staff_login_journal.sql, migrations/20261130003300_price_from.sql, migrations/20261130003400_fiche_boutique.sql, migrations/20261130003500_ban_date_finie.sql, migrations/20261130003600_fiche_suivi.sql, migrations/20261130003700_price_on_request.sql, migrations/20261204003800_facebook_boutique.sql, seed.sql.
--
-- À coller en une seule fois dans Supabase → SQL Editor → Run.
-- • Une seule transaction : en cas d'erreur, rien n'est appliqué.
-- • Rejouable : types, tables, index, politiques et déclencheurs ne sont
--   créés ou remplacés que si besoin ; paramètres et produits d'exemple
--   existants ne sont jamais écrasés (on conflict do nothing).
-- =============================================================================

begin;

-- #############################################################################
-- # migrations/20261124000100_schema.sql
-- #############################################################################
-- =============================================================================
-- 1/4 · Schéma : tables, types, contraintes, index
-- =============================================================================

-- --- Types -------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where n.nspname = 'public' and t.typname = 'product_condition') then
    create type public.product_condition as enum ('neuf', 'occasion', 'reconditionne');
  end if;
end
$$;

do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where n.nspname = 'public' and t.typname = 'order_status') then
    create type public.order_status as enum ('nouvelle', 'confirmee', 'expediee', 'livree', 'annulee');
  end if;
end
$$;

-- --- Horodatage automatique -------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- --- Administrateurs ----------------------------------------------------------
-- Un utilisateur Supabase Auth est administrateur s'il figure dans cette table.
-- Ajout uniquement depuis le tableau de bord Supabase (SQL), jamais depuis le site.

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- --- Catégories ---------------------------------------------------------------

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null default '' check (char_length(description) <= 300),
  image text,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists categories_position_idx on public.categories (position);

create or replace trigger categories_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

-- --- Produits -----------------------------------------------------------------
-- variants : { "colors": [{ "name", "hex" }], "storage": [{ "label", "price", "old_price" }] }
-- specs    : [["Écran", "6,1″ OLED"], ...]
-- Prix en dinars (3 décimales = millimes).

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null default '' check (char_length(description) <= 5000),
  category_id uuid references public.categories (id) on delete set null,
  brand text not null default '' check (char_length(brand) <= 60),
  price numeric(10, 3) not null check (price >= 0),
  old_price numeric(10, 3) check (old_price is null or old_price >= 0),
  stock integer not null default 0 check (stock >= 0),
  condition public.product_condition not null default 'neuf',
  grade text check (grade is null or char_length(grade) <= 40),
  battery smallint check (battery is null or battery between 0 and 100),
  is_new boolean not null default false,
  is_featured boolean not null default false,
  is_active boolean not null default true,
  images text[] not null default '{}',
  variants jsonb not null default '{}'::jsonb check (jsonb_typeof(variants) = 'object'),
  highlights text[] not null default '{}',
  specs jsonb not null default '[]'::jsonb check (jsonb_typeof(specs) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_category_idx on public.products (category_id);
create index if not exists products_active_featured_idx on public.products (is_active, is_featured);
create index if not exists products_stock_idx on public.products (stock) where is_active;

create or replace trigger products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- --- Commandes ----------------------------------------------------------------
-- items : snapshot des lignes au moment de la commande (nom, variante, prix
-- recalculé côté serveur, quantité), indépendant des modifications futures.

create sequence if not exists public.order_number_seq start with 1001;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('CMD-' || nextval('public.order_number_seq')),
  customer_name text not null check (char_length(customer_name) between 2 and 120),
  phone text not null check (phone ~ '^[0-9]{8}$'),
  governorate text not null check (char_length(governorate) between 2 and 40),
  city text not null default '' check (char_length(city) <= 80),
  address text not null default '' check (char_length(address) <= 300),
  delivery_method text not null default 'home' check (char_length(delivery_method) <= 30),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  subtotal numeric(10, 3) not null check (subtotal >= 0),
  delivery_fee numeric(10, 3) not null default 0 check (delivery_fee >= 0),
  total numeric(10, 3) not null check (total >= 0),
  status public.order_status not null default 'nouvelle',
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_status_created_idx on public.orders (status, created_at desc);

create or replace trigger orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- --- Paramètres (clé / valeur) --------------------------------------------------
-- Clés utilisées : store, delivery, announcement (voir la migration 4).

create table if not exists public.settings (
  key text primary key check (key ~ '^[a-z_]+$'),
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create or replace trigger settings_updated_at
  before update on public.settings
  for each row execute function public.set_updated_at();


-- #############################################################################
-- # migrations/20261124000200_security.sql
-- #############################################################################
-- =============================================================================
-- 2/4 · Sécurité : rôle admin et Row Level Security
-- =============================================================================
-- Règles :
--   • lecture publique des catégories, des produits actifs et des paramètres ;
--   • commandes : aucune lecture ni écriture publique directe. Les commandes
--     du site passent par le serveur Next.js, qui appelle public.place_order()
--     (migration 3) : prix recalculés depuis la base, stock décrémenté.
--   • tout le reste est réservé aux administrateurs.

-- --- Rôle admin ---------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- --- Activation de RLS ----------------------------------------------------------

alter table public.admins enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.settings enable row level security;

-- --- admins : chacun peut seulement vérifier sa propre ligne --------------------

drop policy if exists "admins_select_self" on public.admins;
create policy "admins_select_self" on public.admins
  for select to authenticated
  using (user_id = (select auth.uid()));

-- --- categories -------------------------------------------------------------------

drop policy if exists "categories_select_public" on public.categories;
create policy "categories_select_public" on public.categories
  for select to anon, authenticated
  using (true);

drop policy if exists "categories_insert_admin" on public.categories;
create policy "categories_insert_admin" on public.categories
  for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists "categories_update_admin" on public.categories;
create policy "categories_update_admin" on public.categories
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "categories_delete_admin" on public.categories;
create policy "categories_delete_admin" on public.categories
  for delete to authenticated
  using ((select public.is_admin()));

-- --- products : public = actifs seulement ; admin = tout -------------------------

drop policy if exists "products_select_public" on public.products;
create policy "products_select_public" on public.products
  for select to anon, authenticated
  using (is_active or (select public.is_admin()));

drop policy if exists "products_insert_admin" on public.products;
create policy "products_insert_admin" on public.products
  for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists "products_update_admin" on public.products;
create policy "products_update_admin" on public.products
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "products_delete_admin" on public.products;
create policy "products_delete_admin" on public.products
  for delete to authenticated
  using ((select public.is_admin()));

-- --- orders : admin uniquement (création publique via place_order) --------------

drop policy if exists "orders_select_admin" on public.orders;
create policy "orders_select_admin" on public.orders
  for select to authenticated
  using ((select public.is_admin()));

drop policy if exists "orders_update_admin" on public.orders;
create policy "orders_update_admin" on public.orders
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "orders_delete_admin" on public.orders;
create policy "orders_delete_admin" on public.orders
  for delete to authenticated
  using ((select public.is_admin()));

-- --- settings : lecture publique (infos du magasin), écriture admin --------------

drop policy if exists "settings_select_public" on public.settings;
create policy "settings_select_public" on public.settings
  for select to anon, authenticated
  using (true);

drop policy if exists "settings_insert_admin" on public.settings;
create policy "settings_insert_admin" on public.settings
  for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists "settings_update_admin" on public.settings;
create policy "settings_update_admin" on public.settings
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "settings_delete_admin" on public.settings;
create policy "settings_delete_admin" on public.settings
  for delete to authenticated
  using ((select public.is_admin()));

-- --- Séquence des numéros de commande : pas d'accès public ------------------------

revoke all on sequence public.order_number_seq from anon, authenticated;


-- #############################################################################
-- # migrations/20261124000300_orders.sql
-- #############################################################################
-- =============================================================================
-- 3/4 · Commandes : création sûre et gestion du stock
-- =============================================================================

-- --- place_order ----------------------------------------------------------------
-- Appelée uniquement par le serveur Next.js (clé service_role), après validation
-- zod et anti-spam. Ne fait AUCUNE confiance aux prix envoyés : ils sont relus
-- en base, variante par variante. Le stock est décrémenté dans la même
-- transaction, avec verrouillage des lignes produits : deux clients ne peuvent
-- pas acheter le dernier exemplaire en même temps.
--
-- p_customer : { name, phone (8 chiffres), governorate, city, address, note }
-- p_items    : [{ product_id, qty, color?, storage? }]
-- p_delivery : identifiant d'option ("home", "express", "pickup")
--
-- Erreurs levées (message) : invalid_items, invalid_qty, product_unavailable,
-- invalid_variant, insufficient_stock, invalid_delivery.

create or replace function public.place_order(p_customer jsonb, p_items jsonb, p_delivery text)
returns table (order_id uuid, order_number text, order_total numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_price numeric;
  v_color text;
  v_storage text;
  v_lines jsonb := '[]'::jsonb;
  v_subtotal numeric := 0;
  v_fee numeric := 0;
  v_delivery jsonb;
  v_option jsonb;
  v_free_from numeric;
  v_order public.orders%rowtype;
begin
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 30 then
    raise exception 'invalid_items';
  end if;

  -- Verrouille les produits concernés dans un ordre stable (évite les interblocages)
  perform 1
    from public.products
    where id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e)
    order by id
    for update;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'qty')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'invalid_qty';
    end if;

    select * into v_product
      from public.products
      where id = (v_item ->> 'product_id')::uuid and is_active;
    if not found then
      raise exception 'product_unavailable';
    end if;

    v_color := nullif(v_item ->> 'color', '');
    v_storage := nullif(v_item ->> 'storage', '');

    -- Prix : celui de la capacité choisie, sinon le prix de base
    v_price := v_product.price;
    if jsonb_array_length(coalesce(v_product.variants -> 'storage', '[]'::jsonb)) > 0 then
      select (s ->> 'price')::numeric into v_price
        from jsonb_array_elements(v_product.variants -> 'storage') s
        where s ->> 'label' = v_storage;
      if v_price is null then
        raise exception 'invalid_variant';
      end if;
    end if;

    -- Couleur : doit exister si le produit en propose
    if jsonb_array_length(coalesce(v_product.variants -> 'colors', '[]'::jsonb)) > 0
       and not exists (
         select 1 from jsonb_array_elements(v_product.variants -> 'colors') c where c ->> 'name' = v_color
       ) then
      raise exception 'invalid_variant';
    end if;

    -- Décrément atomique : échoue si le stock (déjà réduit par une ligne précédente) ne suffit plus
    update public.products set stock = stock - v_qty where id = v_product.id and stock >= v_qty;
    if not found then
      raise exception 'insufficient_stock' using detail = v_product.name;
    end if;

    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id,
      'slug', v_product.slug,
      'name', v_product.name,
      'color', v_color,
      'storage', v_storage,
      'qty', v_qty,
      'price', v_price,
      'image', v_product.images[1]
    );
    v_subtotal := v_subtotal + v_price * v_qty;
  end loop;

  -- Livraison : option, frais par gouvernorat, seuil de gratuité (paramètres)
  select value into v_delivery from public.settings where key = 'delivery';
  select o into v_option
    from jsonb_array_elements(coalesce(v_delivery -> 'options', '[]'::jsonb)) o
    where o ->> 'id' = p_delivery;
  if v_option is null then
    raise exception 'invalid_delivery';
  end if;

  v_free_from := (v_delivery ->> 'free_from')::numeric;
  if p_delivery = 'pickup' then
    v_fee := 0;
  elsif p_delivery = 'home' then
    v_fee := coalesce(
      (v_delivery -> 'governorate_fees' ->> (p_customer ->> 'governorate'))::numeric,
      (v_option ->> 'price')::numeric,
      0
    );
    if v_free_from is not null and v_subtotal >= v_free_from then
      v_fee := 0;
    end if;
  else
    v_fee := coalesce((v_option ->> 'price')::numeric, 0);
  end if;

  insert into public.orders (
    customer_name, phone, governorate, city, address, delivery_method,
    items, subtotal, delivery_fee, total, note
  ) values (
    trim(p_customer ->> 'name'),
    p_customer ->> 'phone',
    p_customer ->> 'governorate',
    coalesce(trim(p_customer ->> 'city'), ''),
    coalesce(trim(p_customer ->> 'address'), ''),
    p_delivery,
    v_lines,
    v_subtotal,
    v_fee,
    v_subtotal + v_fee,
    nullif(trim(p_customer ->> 'note'), '')
  )
  returning * into v_order;

  return query select v_order.id, v_order.number, v_order.total;
end;
$$;

revoke all on function public.place_order(jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb, text) to service_role;

-- --- Restockage à l'annulation ----------------------------------------------------
-- Commande annulée : les quantités reviennent en stock. Commande « désannulée » :
-- elles sont reprises (erreur si le stock ne suffit plus).

create or replace function public.orders_restock_on_cancel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line jsonb;
begin
  if new.status = 'annulee' and old.status <> 'annulee' then
    for v_line in select * from jsonb_array_elements(new.items) loop
      update public.products
        set stock = stock + (v_line ->> 'qty')::integer
        where id = (v_line ->> 'product_id')::uuid;
    end loop;
  elsif old.status = 'annulee' and new.status <> 'annulee' then
    for v_line in select * from jsonb_array_elements(new.items) loop
      update public.products
        set stock = stock - (v_line ->> 'qty')::integer
        where id = (v_line ->> 'product_id')::uuid and stock >= (v_line ->> 'qty')::integer;
      if not found and exists (select 1 from public.products where id = (v_line ->> 'product_id')::uuid) then
        raise exception 'insufficient_stock' using detail = v_line ->> 'name';
      end if;
    end loop;
  end if;
  return new;
end;
$$;

create or replace trigger orders_restock
  after update of status on public.orders
  for each row execute function public.orders_restock_on_cancel();


-- #############################################################################
-- # migrations/20261124000400_storage_settings.sql
-- #############################################################################
-- =============================================================================
-- 4/4 · Stockage des photos et paramètres par défaut
-- =============================================================================

-- --- Bucket « catalog » : photos produits et catégories -------------------------
-- Public en lecture (URL directes), écriture réservée aux admins.
-- Les photos sont compressées dans le navigateur avant envoi (≤ 5 Mo ici en garde-fou).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog', 'catalog', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do nothing;

drop policy if exists "catalog_insert_admin" on storage.objects;
create policy "catalog_insert_admin" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'catalog' and (select public.is_admin()));

drop policy if exists "catalog_update_admin" on storage.objects;
create policy "catalog_update_admin" on storage.objects
  for update to authenticated
  using (bucket_id = 'catalog' and (select public.is_admin()))
  with check (bucket_id = 'catalog' and (select public.is_admin()));

drop policy if exists "catalog_delete_admin" on storage.objects;
create policy "catalog_delete_admin" on storage.objects
  for delete to authenticated
  using (bucket_id = 'catalog' and (select public.is_admin()));

-- --- Paramètres par défaut (modifiables ensuite depuis /admin/parametres) -------
-- Valeurs reprises de config/site.ts. « on conflict do nothing » : relancer la
-- migration n'écrase jamais ce que le commerçant a saisi.

insert into public.settings (key, value) values
(
  'store',
  '{
    "name": "Boutique Mobile",
    "whatsapp": "21600000000",
    "phone": "+216 00 000 000",
    "email": "contact@example.tn",
    "address": { "street": "Avenue Habib Bourguiba", "city": "Tunis", "governorate": "Tunis", "postal_code": "1000" },
    "hours": [
      { "days": "Lundi – Samedi", "time": "09:00 – 20:00" },
      { "days": "Dimanche", "time": "10:00 – 14:00" }
    ]
  }'::jsonb
),
(
  'delivery',
  '{
    "free_from": 300,
    "options": [
      { "id": "home", "label": "Livraison à domicile", "price": 8, "delay": "24 – 72 h" },
      { "id": "express", "label": "Express (Grand Tunis)", "price": 12, "delay": "Le jour même" },
      { "id": "pickup", "label": "Retrait en magasin", "price": 0, "delay": "Sous 2 h" }
    ],
    "governorate_fees": {}
  }'::jsonb
),
(
  'announcement',
  '{ "enabled": false, "text": "", "link": "" }'::jsonb
)
on conflict (key) do nothing;


-- #############################################################################
-- # migrations/20261124000500_storage_admin_select.sql
-- #############################################################################
-- =============================================================================
-- 5 · Stockage : lecture des fichiers par les admins
-- =============================================================================
-- Supprimer ou remplacer une photo dans Storage exige aussi le droit de
-- lecture (SELECT) sur storage.objects. Le bucket reste public pour l'affichage
-- des photos sur le site ; cette politique ne sert qu'à l'administration.

drop policy if exists "catalog_select_admin" on storage.objects;
create policy "catalog_select_admin" on storage.objects
  for select to authenticated
  using (bucket_id = 'catalog' and (select public.is_admin()));


-- #############################################################################
-- # migrations/20261124000600_grants.sql
-- #############################################################################
-- =============================================================================
-- 6 · Droits d'accès explicites (GRANT) pour l'API Supabase
-- =============================================================================
-- Les projets Supabase récents n'accordent plus automatiquement de droits sur
-- les tables créées en SQL : sans GRANT, Postgres refuse l'accès (« permission
-- denied for table … ») AVANT même d'évaluer la Row Level Security.
--
-- Deux verrous successifs :
--   1. GRANT : quelles opérations un rôle peut tenter sur une table ;
--   2. RLS   : quelles lignes il peut réellement lire ou modifier.
-- On accorde ici le strict nécessaire aux politiques de la migration 2 :
--
--   table       anon      authenticated (filtré par RLS)          service_role
--   categories  select    select, insert, update, delete (admin)  tout
--   products    select    select, insert, update, delete (admin)  tout
--   settings    select    select, insert, update, delete (admin)  tout
--   orders      —         select, update, delete (admin)          tout
--   admins      —         select (sa propre ligne)                tout
--
-- Les commandes ne sont jamais insérées directement : place_order() (security
-- definer, exécutable par service_role seulement) s'en charge.
-- Rejouable : on retire d'abord tout droit, puis on accorde.

grant usage on schema public to anon, authenticated, service_role;

-- --- Remise à zéro (retire aussi TRUNCATE, REFERENCES, TRIGGER accordés par
--     l'ancien comportement « grant all » des projets plus anciens) ---------------
revoke all on table public.categories, public.products, public.settings, public.orders, public.admins
  from anon, authenticated;

-- --- Catalogue et réglages : lecture publique, écriture admin (RLS) ----------------
grant select on table public.categories, public.products, public.settings to anon;
grant select, insert, update, delete on table public.categories, public.products, public.settings to authenticated;

-- --- Commandes : aucun accès public ; l'admin lit, change le statut, supprime -------
grant select, update, delete on table public.orders to authenticated;

-- --- Admins : chacun ne peut que vérifier sa propre ligne (RLS) ---------------------
grant select on table public.admins to authenticated;

-- --- service_role (serveur uniquement) : accès complet ------------------------------
grant all on table public.categories, public.products, public.settings, public.orders, public.admins to service_role;
grant usage, select on sequence public.order_number_seq to service_role;

-- --- Fonctions -------------------------------------------------------------------------
-- is_admin() : appelée par les politiques RLS et par le site (rpc) ;
-- s'exécute avec les droits de son propriétaire (security definer).
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- place_order() : serveur uniquement.
revoke all on function public.place_order(jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb, text) to service_role;

-- Fonctions de déclencheurs : jamais appelées directement.
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.orders_restock_on_cancel() from public, anon, authenticated;


-- #############################################################################
-- # migrations/20261125000700_dashboard.sql
-- #############################################################################
-- =============================================================================
-- 7 · Tableau de bord : statistiques des commandes
-- =============================================================================
-- Calculées en base (une requête au lieu de rapatrier toutes les commandes),
-- à l'heure de Bamako (GMT) pour que « aujourd'hui » corresponde à la journée du magasin.
--
-- security invoker : s'exécute avec les droits de l'appelant, donc soumise à la
-- RLS des commandes ; un non-admin est en plus refusé explicitement.
-- Périodes calendaires : jour, semaine (depuis lundi), mois (depuis le 1er).
-- Chiffre d'affaires = total des commandes non annulées (livraison comprise) ;
-- « encaissé » = commandes livrées (paiement à la livraison).

create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_now timestamp := now() at time zone 'Africa/Bamako';
  v_day timestamp := date_trunc('day', v_now);
  v_week timestamp := date_trunc('week', v_now);
  v_month timestamp := date_trunc('month', v_now);
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with o as (
    select status, total, created_at at time zone 'Africa/Bamako' as local_at
    from public.orders
    -- commandes du mois + toutes celles encore à traiter (quelle que soit leur date)
    where created_at >= (v_month at time zone 'Africa/Bamako')
       or status in ('nouvelle', 'confirmee', 'expediee')
  )
  select jsonb_build_object(
    'today', jsonb_build_object(
      'orders', count(*) filter (where local_at >= v_day and status <> 'annulee'),
      'revenue', coalesce(sum(total) filter (where local_at >= v_day and status <> 'annulee'), 0)
    ),
    'week', jsonb_build_object(
      'orders', count(*) filter (where local_at >= v_week and status <> 'annulee'),
      'revenue', coalesce(sum(total) filter (where local_at >= v_week and status <> 'annulee'), 0)
    ),
    'month', jsonb_build_object(
      'orders', count(*) filter (where local_at >= v_month and status <> 'annulee'),
      'revenue', coalesce(sum(total) filter (where local_at >= v_month and status <> 'annulee'), 0),
      'collected', coalesce(sum(total) filter (where local_at >= v_month and status = 'livree'), 0),
      'cancelled', count(*) filter (where local_at >= v_month and status = 'annulee')
    ),
    'pending', jsonb_build_object(
      'nouvelle', count(*) filter (where status = 'nouvelle'),
      'confirmee', count(*) filter (where status = 'confirmee'),
      'expediee', count(*) filter (where status = 'expediee')
    ),
    'generated_at', now()
  )
  into v_result
  from o;

  return v_result;
end;
$$;

revoke all on function public.admin_dashboard_stats() from public, anon;
grant execute on function public.admin_dashboard_stats() to authenticated, service_role;

-- --- Commandes : droits resserrés à l'usage réel de l'admin -----------------------
-- L'admin ne modifie que le statut (le restockage à l'annulation est fait par
-- le déclencheur) et ne supprime jamais une commande : une suppression
-- fausserait le stock. Montants, articles et coordonnées sont donc
-- non modifiables via l'API, même pour un admin.
revoke update, delete on table public.orders from authenticated;
grant update (status) on table public.orders to authenticated;


-- #############################################################################
-- # migrations/20261125000800_mali.sql
-- #############################################################################
-- =============================================================================
-- 8 · Adaptation au Mali : FCFA, zones de livraison, +223, Mobile Money
-- =============================================================================
-- Rejouable. Ne remplace jamais une saisie du commerçant : les valeurs
-- d'exemple tunisiennes ne sont converties que si elles sont restées intactes.

-- --- 1. Montants en francs CFA : entiers, sans décimales ----------------------
-- numeric(10,3) (dinars, millimes) plafonnait à 9 999 999 : insuffisant en FCFA
-- pour une grosse commande. numeric(12,0) : jusqu'à 999 milliards, arrondi à l'unité.

alter table public.products
  alter column price type numeric(12, 0) using round(price),
  alter column old_price type numeric(12, 0) using round(old_price);

alter table public.orders
  alter column subtotal type numeric(12, 0) using round(subtotal),
  alter column delivery_fee type numeric(12, 0) using round(delivery_fee),
  alter column total type numeric(12, 0) using round(total);

-- --- 2. Commandes : « gouvernorat » devient « région / commune » ---------------

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'orders' and column_name = 'governorate') then
    alter table public.orders rename column governorate to region;
  end if;
  if exists (select 1 from pg_constraint where conname = 'orders_governorate_check') then
    alter table public.orders rename constraint orders_governorate_check to orders_region_check;
  end if;
end
$$;

alter table public.orders drop constraint if exists orders_region_check;
alter table public.orders add constraint orders_region_check check (char_length(region) between 2 and 80);

-- Mode de paiement choisi par le client (pas de paiement en ligne)
alter table public.orders add column if not exists payment_method text not null default 'cod';
alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method in ('cod', 'orange_money', 'moov_money', 'wave', 'sama_money', 'virement'));

-- --- 3. Zones de livraison --------------------------------------------------------
-- District de Bamako (communes I à VI) puis régions. Frais, délai et activation
-- modifiables dans /admin/parametres. id = identifiant stable (non modifiable).

create table if not exists public.delivery_zones (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 2 and 80),
  zone_group text not null check (zone_group in ('bamako', 'region')),
  fee numeric(12, 0) not null default 0 check (fee >= 0),
  delay text not null default '' check (char_length(delay) <= 40),
  is_active boolean not null default true,
  position integer not null default 0,
  updated_at timestamptz not null default now()
);

create or replace trigger delivery_zones_updated_at
  before update on public.delivery_zones
  for each row execute function public.set_updated_at();

alter table public.delivery_zones enable row level security;

drop policy if exists "delivery_zones_select_public" on public.delivery_zones;
create policy "delivery_zones_select_public" on public.delivery_zones
  for select to anon, authenticated
  using (is_active or (select public.is_admin()));

drop policy if exists "delivery_zones_insert_admin" on public.delivery_zones;
create policy "delivery_zones_insert_admin" on public.delivery_zones
  for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists "delivery_zones_update_admin" on public.delivery_zones;
create policy "delivery_zones_update_admin" on public.delivery_zones
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "delivery_zones_delete_admin" on public.delivery_zones;
create policy "delivery_zones_delete_admin" on public.delivery_zones
  for delete to authenticated
  using ((select public.is_admin()));

-- Droits au strict nécessaire (cf. migration 6) : lecture publique des zones
-- actives (RLS), modification par l'admin, pas de suppression depuis l'API
-- (une zone se désactive ; la supprimer casserait l'historique).
revoke all on table public.delivery_zones from anon, authenticated;
grant select on table public.delivery_zones to anon;
grant select, insert, update on table public.delivery_zones to authenticated;
grant all on table public.delivery_zones to service_role;

insert into public.delivery_zones (id, name, zone_group, fee, delay, is_active, position) values
  ('bamako-commune-1', 'Bamako – Commune I', 'bamako', 1500, '24 h', true, 0),
  ('bamako-commune-2', 'Bamako – Commune II', 'bamako', 1500, '24 h', true, 1),
  ('bamako-commune-3', 'Bamako – Commune III', 'bamako', 1500, '24 h', true, 2),
  ('bamako-commune-4', 'Bamako – Commune IV', 'bamako', 1500, '24 h', true, 3),
  ('bamako-commune-5', 'Bamako – Commune V', 'bamako', 2000, '24 h', true, 4),
  ('bamako-commune-6', 'Bamako – Commune VI', 'bamako', 2000, '24 h', true, 5),
  ('kayes', 'Région de Kayes', 'region', 5000, '3 à 5 jours', true, 6),
  ('koulikoro', 'Région de Koulikoro', 'region', 3000, '1 à 2 jours', true, 7),
  ('sikasso', 'Région de Sikasso', 'region', 4000, '2 à 4 jours', true, 8),
  ('segou', 'Région de Ségou', 'region', 4000, '2 à 4 jours', true, 9),
  ('mopti', 'Région de Mopti', 'region', 5000, '3 à 5 jours', true, 10),
  ('tombouctou', 'Région de Tombouctou', 'region', 7500, '5 à 7 jours', true, 11),
  ('gao', 'Région de Gao', 'region', 7500, '5 à 7 jours', true, 12),
  ('kidal', 'Région de Kidal', 'region', 10000, 'Sur demande', false, 13),
  ('menaka', 'Région de Ménaka', 'region', 10000, 'Sur demande', false, 14),
  ('taoudenit', 'Région de Taoudénit', 'region', 10000, 'Sur demande', false, 15)
on conflict (id) do nothing;

-- --- 4. Paramètres : livraison, paiement, magasin --------------------------------

-- Livraison : remplace l'ancienne structure (options + frais par gouvernorat)
update public.settings
  set value = '{ "free_from": 100000, "pickup": { "enabled": true, "label": "Retrait en magasin", "delay": "Sous 2 h" } }'::jsonb
  where key = 'delivery' and (value ? 'governorate_fees' or value ? 'options');

insert into public.settings (key, value) values
  ('delivery', '{ "free_from": 100000, "pickup": { "enabled": true, "label": "Retrait en magasin", "delay": "Sous 2 h" } }'::jsonb)
on conflict (key) do nothing;

-- Paiement : modes activables, numéros Mobile Money du magasin (exemples)
insert into public.settings (key, value) values
  ('payment', '{
  "methods": [
    {
      "id": "cod",
      "label": "Paiement à la livraison",
      "account": "",
      "instructions": "Vous payez en espèces au livreur, après avoir vérifié le colis.",
      "enabled": true
    },
    {
      "id": "orange_money",
      "label": "Orange Money",
      "account": "+223 70 00 00 00",
      "instructions": "Nous vous envoyons le numéro et le montant exact par WhatsApp après confirmation.",
      "enabled": true
    },
    {
      "id": "moov_money",
      "label": "Moov Money",
      "account": "+223 60 00 00 00",
      "instructions": "Nous vous envoyons le numéro et le montant exact par WhatsApp après confirmation.",
      "enabled": true
    },
    {
      "id": "wave",
      "label": "Wave",
      "account": "+223 70 00 00 00",
      "instructions": "Nous vous envoyons le lien ou le numéro Wave par WhatsApp après confirmation.",
      "enabled": true
    },
    {
      "id": "sama_money",
      "label": "Sama Money",
      "account": "+223 70 00 00 00",
      "instructions": "Nous vous envoyons le numéro et le montant exact par WhatsApp après confirmation.",
      "enabled": true
    },
    {
      "id": "virement",
      "label": "Virement bancaire",
      "account": "",
      "instructions": "Nous vous envoyons nos coordonnées bancaires par WhatsApp après confirmation.",
      "enabled": true
    }
  ]
}'::jsonb)
on conflict (key) do nothing;

-- Magasin : chaque champ est converti SEULEMENT s'il contient encore la valeur
-- d'exemple tunisienne ; tout champ déjà saisi par le commerçant est conservé.
update public.settings
  set value = value
    || case when value ->> 'whatsapp' = '21600000000' then '{ "whatsapp": "22370000000" }'::jsonb else '{}'::jsonb end
    || case when value ->> 'phone' = '+216 00 000 000' then '{ "phone": "+223 70 00 00 00" }'::jsonb else '{}'::jsonb end
    || case when value ->> 'email' = 'contact@example.tn' then '{ "email": "contact@example.com" }'::jsonb else '{}'::jsonb end
    || case when value -> 'address' ->> 'street' = 'Avenue Habib Bourguiba' and value -> 'address' ->> 'city' = 'Tunis'
         then '{ "address": { "street": "Rue 311, ACI 2000", "district": "Commune IV", "city": "Bamako" } }'::jsonb else '{}'::jsonb end
    || case when value -> 'hours' = '[{ "days": "Lundi – Samedi", "time": "09:00 – 20:00" }, { "days": "Dimanche", "time": "10:00 – 14:00" }]'::jsonb
         then '{ "hours": [{ "days": "Lundi – Samedi", "time": "08:30 – 20:00" }, { "days": "Dimanche", "time": "10:00 – 14:00" }] }'::jsonb else '{}'::jsonb end
    || case when value ? 'time_zone' then '{}'::jsonb else '{ "time_zone": "Africa/Bamako" }'::jsonb end
  where key = 'store';

-- --- 5. Produits d'exemple : prix en FCFA ------------------------------------------
-- Uniquement si le prix ET les capacités sont encore ceux de l'exemple en dinars :
-- un prix modifié par le commerçant n'est jamais touché.

update public.products
  set price = 750000, old_price = null,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[{"label":"128 Go","price":750000},{"label":"256 Go","price":830000},{"label":"512 Go","price":980000}]'::jsonb) else variants end
  where slug = 'iphone-15-pro' and price = 4799 and coalesce(variants -> 'storage', '[]'::jsonb) = '[{"label":"128 Go","price":4799},{"label":"256 Go","price":5299},{"label":"512 Go","price":6199}]'::jsonb;

update public.products
  set price = 700000, old_price = 750000,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[{"label":"256 Go","price":700000,"old_price":750000},{"label":"512 Go","price":780000,"old_price":830000}]'::jsonb) else variants end
  where slug = 'samsung-galaxy-s24-ultra' and price = 4399 and coalesce(variants -> 'storage', '[]'::jsonb) = '[{"label":"256 Go","price":4399,"old_price":4699},{"label":"512 Go","price":4899,"old_price":5199}]'::jsonb;

update public.products
  set price = 400000, old_price = null,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[{"label":"128 Go","price":400000},{"label":"256 Go","price":460000}]'::jsonb) else variants end
  where slug = 'iphone-13' and price = 2499 and coalesce(variants -> 'storage', '[]'::jsonb) = '[{"label":"128 Go","price":2499},{"label":"256 Go","price":2899}]'::jsonb;

update public.products
  set price = 215000, old_price = null,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[{"label":"128 Go","price":215000},{"label":"256 Go","price":245000}]'::jsonb) else variants end
  where slug = 'samsung-galaxy-a55' and price = 1349 and coalesce(variants -> 'storage', '[]'::jsonb) = '[{"label":"128 Go","price":1349},{"label":"256 Go","price":1549}]'::jsonb;

update public.products
  set price = 175000, old_price = 190000,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[{"label":"256 Go","price":175000,"old_price":190000},{"label":"512 Go","price":205000,"old_price":220000}]'::jsonb) else variants end
  where slug = 'xiaomi-redmi-note-13-pro' and price = 1099 and coalesce(variants -> 'storage', '[]'::jsonb) = '[{"label":"256 Go","price":1099,"old_price":1199},{"label":"512 Go","price":1299,"old_price":1399}]'::jsonb;

update public.products
  set price = 270000, old_price = 350000,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[{"label":"128 Go","price":270000,"old_price":350000},{"label":"256 Go","price":300000,"old_price":380000}]'::jsonb) else variants end
  where slug = 'iphone-12-pro-occasion' and price = 1699 and coalesce(variants -> 'storage', '[]'::jsonb) = '[{"label":"128 Go","price":1699,"old_price":2199},{"label":"256 Go","price":1899,"old_price":2399}]'::jsonb;

update public.products
  set price = 165000, old_price = 220000,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[{"label":"64 Go","price":165000,"old_price":220000},{"label":"128 Go","price":190000,"old_price":245000}]'::jsonb) else variants end
  where slug = 'iphone-11-occasion' and price = 1049 and coalesce(variants -> 'storage', '[]'::jsonb) = '[{"label":"64 Go","price":1049,"old_price":1399},{"label":"128 Go","price":1199,"old_price":1549}]'::jsonb;

update public.products
  set price = 120000, old_price = null,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[{"label":"64 Go","price":120000}]'::jsonb) else variants end
  where slug = 'iphone-xs-occasion' and price = 749 and coalesce(variants -> 'storage', '[]'::jsonb) = '[{"label":"64 Go","price":749}]'::jsonb;

update public.products
  set price = 220000, old_price = 300000,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[{"label":"256 Go","price":220000,"old_price":300000}]'::jsonb) else variants end
  where slug = 'samsung-galaxy-s21-ultra-occasion' and price = 1399 and coalesce(variants -> 'storage', '[]'::jsonb) = '[{"label":"256 Go","price":1399,"old_price":1899}]'::jsonb;

update public.products
  set price = 145000, old_price = 160000,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[]'::jsonb) else variants end
  where slug = 'airpods-pro-2' and price = 899 and coalesce(variants -> 'storage', '[]'::jsonb) = '[]'::jsonb;

update public.products
  set price = 30000, old_price = null,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[]'::jsonb) else variants end
  where slug = 'ecouteurs-sans-fil-anc' and price = 189 and coalesce(variants -> 'storage', '[]'::jsonb) = '[]'::jsonb;

update public.products
  set price = 10000, old_price = null,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[]'::jsonb) else variants end
  where slug = 'chargeur-rapide-usb-c-20w' and price = 79 and coalesce(variants -> 'storage', '[]'::jsonb) = '[]'::jsonb;

update public.products
  set price = 5000, old_price = null,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[]'::jsonb) else variants end
  where slug = 'coque-fibre-aramide' and price = 59 and coalesce(variants -> 'storage', '[]'::jsonb) = '[]'::jsonb;

update public.products
  set price = 55000, old_price = 65000,
      variants = case when variants ? 'storage' then jsonb_set(variants, '{storage}', '[]'::jsonb) else variants end
  where slug = 'casque-bluetooth' and price = 349 and coalesce(variants -> 'storage', '[]'::jsonb) = '[]'::jsonb;

-- --- 6. Création de commande : zones et paiement -----------------------------------
-- Remplace la version « gouvernorats ». Toujours appelée par le serveur seul
-- (service_role), toujours sans confiance envers le navigateur :
--   • prix relus en base (capacité par capacité), stock décrémenté atomiquement ;
--   • frais lus dans la zone ACTIVE choisie (p_customer.zone_id), livraison
--     offerte au-delà du seuil ; retrait en magasin gratuit ;
--   • mode de paiement accepté seulement s'il est activé dans les paramètres.
-- p_customer : { name, phone (8 chiffres), zone_id, city, address, note }
-- Erreurs : invalid_items, invalid_qty, product_unavailable, invalid_variant,
-- insufficient_stock, invalid_delivery, invalid_zone, invalid_payment.

drop function if exists public.place_order(jsonb, jsonb, text);

create or replace function public.place_order(p_customer jsonb, p_items jsonb, p_delivery text, p_payment text)
returns table (order_id uuid, order_number text, order_total numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_zone public.delivery_zones%rowtype;
  v_qty integer;
  v_price numeric;
  v_color text;
  v_storage text;
  v_lines jsonb := '[]'::jsonb;
  v_subtotal numeric := 0;
  v_fee numeric := 0;
  v_region text;
  v_delivery jsonb;
  v_payment jsonb;
  v_free_from numeric;
  v_order public.orders%rowtype;
begin
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 30 then
    raise exception 'invalid_items';
  end if;

  -- Mode de paiement : doit exister et être activé
  select value into v_payment from public.settings where key = 'payment';
  if not exists (
    select 1 from jsonb_array_elements(coalesce(v_payment -> 'methods', '[]'::jsonb)) m
    where m ->> 'id' = p_payment and coalesce((m ->> 'enabled')::boolean, false)
  ) then
    raise exception 'invalid_payment';
  end if;

  perform 1
    from public.products
    where id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e)
    order by id
    for update;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'qty')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'invalid_qty';
    end if;

    select * into v_product
      from public.products
      where id = (v_item ->> 'product_id')::uuid and is_active;
    if not found then
      raise exception 'product_unavailable';
    end if;

    v_color := nullif(v_item ->> 'color', '');
    v_storage := nullif(v_item ->> 'storage', '');

    v_price := v_product.price;
    if jsonb_array_length(coalesce(v_product.variants -> 'storage', '[]'::jsonb)) > 0 then
      select (s ->> 'price')::numeric into v_price
        from jsonb_array_elements(v_product.variants -> 'storage') s
        where s ->> 'label' = v_storage;
      if v_price is null then
        raise exception 'invalid_variant';
      end if;
    end if;

    if jsonb_array_length(coalesce(v_product.variants -> 'colors', '[]'::jsonb)) > 0
       and not exists (
         select 1 from jsonb_array_elements(v_product.variants -> 'colors') c where c ->> 'name' = v_color
       ) then
      raise exception 'invalid_variant';
    end if;

    update public.products set stock = stock - v_qty where id = v_product.id and stock >= v_qty;
    if not found then
      raise exception 'insufficient_stock' using detail = v_product.name;
    end if;

    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id,
      'slug', v_product.slug,
      'name', v_product.name,
      'color', v_color,
      'storage', v_storage,
      'qty', v_qty,
      'price', round(v_price),
      'image', v_product.images[1]
    );
    v_subtotal := v_subtotal + round(v_price) * v_qty;
  end loop;

  -- Livraison
  select value into v_delivery from public.settings where key = 'delivery';
  if p_delivery = 'pickup' then
    if coalesce((v_delivery -> 'pickup' ->> 'enabled')::boolean, true) is not true then
      raise exception 'invalid_delivery';
    end if;
    v_fee := 0;
    v_region := coalesce(v_delivery -> 'pickup' ->> 'label', 'Retrait en magasin');
  elsif p_delivery = 'home' then
    select * into v_zone from public.delivery_zones where id = p_customer ->> 'zone_id' and is_active;
    if not found then
      raise exception 'invalid_zone';
    end if;
    v_fee := v_zone.fee;
    v_region := v_zone.name;
    v_free_from := (v_delivery ->> 'free_from')::numeric;
    if v_free_from is not null and v_subtotal >= v_free_from then
      v_fee := 0;
    end if;
  else
    raise exception 'invalid_delivery';
  end if;

  insert into public.orders (
    customer_name, phone, region, city, address, delivery_method, payment_method,
    items, subtotal, delivery_fee, total, note
  ) values (
    trim(p_customer ->> 'name'),
    p_customer ->> 'phone',
    v_region,
    coalesce(trim(p_customer ->> 'city'), ''),
    case when p_delivery = 'pickup' then '' else coalesce(trim(p_customer ->> 'address'), '') end,
    p_delivery,
    p_payment,
    v_lines,
    v_subtotal,
    v_fee,
    v_subtotal + v_fee,
    nullif(trim(p_customer ->> 'note'), '')
  )
  returning * into v_order;

  return query select v_order.id, v_order.number, v_order.total;
end;
$$;

revoke all on function public.place_order(jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb, text, text) to service_role;


-- #############################################################################
-- # migrations/20261125000900_mobile_empire.sql
-- #############################################################################
-- =============================================================================
-- 9 · Personnalisation Mobile Empire : avis clients, paiement, infos magasin
-- =============================================================================
-- Rejouable. Ne remplace jamais une saisie du commerçant : les paramètres ne
-- sont modifiés que s'ils contiennent encore les valeurs d'exemple.

-- --- 1. Avis clients ------------------------------------------------------------
-- Gérés dans /admin/avis. Seuls les avis publiés sont visibles sur le site.
-- La table démarre VIDE : la section « Avis » de l'accueil reste masquée tant
-- que le commerçant n'a pas saisi de vrais avis (aucun faux avis en ligne).

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  city text not null default '' check (char_length(city) <= 60),
  rating smallint not null default 5 check (rating between 1 and 5),
  text text not null check (char_length(text) between 1 and 600),
  product text check (product is null or char_length(product) <= 80),
  is_published boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists reviews_published_position_idx on public.reviews (is_published, position, created_at desc);

create or replace trigger reviews_updated_at
  before update on public.reviews
  for each row execute function public.set_updated_at();

alter table public.reviews enable row level security;

drop policy if exists "reviews_select_public" on public.reviews;
create policy "reviews_select_public" on public.reviews
  for select to anon, authenticated
  using (is_published or (select public.is_admin()));

drop policy if exists "reviews_insert_admin" on public.reviews;
create policy "reviews_insert_admin" on public.reviews
  for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists "reviews_update_admin" on public.reviews;
create policy "reviews_update_admin" on public.reviews
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "reviews_delete_admin" on public.reviews;
create policy "reviews_delete_admin" on public.reviews
  for delete to authenticated
  using ((select public.is_admin()));

-- Droits au strict nécessaire (cf. migration 6) : lecture publique (filtrée par
-- la RLS), gestion complète par l'admin.
revoke all on table public.reviews from anon, authenticated;
grant select on table public.reviews to anon;
grant select, insert, update, delete on table public.reviews to authenticated;
grant all on table public.reviews to service_role;

-- --- 2. Paiement : à la livraison uniquement pour l'instant -----------------------
-- Les autres modes restent configurés mais désactivés ; ils se réactivent dans
-- /admin/parametres. Uniquement si les modes sont encore ceux de l'exemple
-- (migration 8) : un réglage du commerçant n'est jamais touché.

update public.settings
  set value = jsonb_set(
    value,
    '{methods}',
    (select jsonb_agg(case when m ->> 'id' = 'cod' then m else jsonb_set(m, '{enabled}', 'false'::jsonb) end order by ord)
       from jsonb_array_elements(value -> 'methods') with ordinality as e(m, ord))
  )
  where key = 'payment'
    and value = '{
  "methods": [
    { "id": "cod", "label": "Paiement à la livraison", "account": "", "instructions": "Vous payez en espèces au livreur, après avoir vérifié le colis.", "enabled": true },
    { "id": "orange_money", "label": "Orange Money", "account": "+223 70 00 00 00", "instructions": "Nous vous envoyons le numéro et le montant exact par WhatsApp après confirmation.", "enabled": true },
    { "id": "moov_money", "label": "Moov Money", "account": "+223 60 00 00 00", "instructions": "Nous vous envoyons le numéro et le montant exact par WhatsApp après confirmation.", "enabled": true },
    { "id": "wave", "label": "Wave", "account": "+223 70 00 00 00", "instructions": "Nous vous envoyons le lien ou le numéro Wave par WhatsApp après confirmation.", "enabled": true },
    { "id": "sama_money", "label": "Sama Money", "account": "+223 70 00 00 00", "instructions": "Nous vous envoyons le numéro et le montant exact par WhatsApp après confirmation.", "enabled": true },
    { "id": "virement", "label": "Virement bancaire", "account": "", "instructions": "Nous vous envoyons nos coordonnées bancaires par WhatsApp après confirmation.", "enabled": true }
  ]
}'::jsonb;

-- --- 3. Magasin : coordonnées Mobile Empire ----------------------------------------
-- Champ par champ, seulement si la valeur est encore celle de l'exemple.
-- TODO client : confirmer le numéro WhatsApp (repris du premier numéro).

update public.settings
  set value = value
    || case when coalesce(value ->> 'name', 'Boutique Mobile') = 'Boutique Mobile' then '{ "name": "Mobile Empire" }'::jsonb else '{}'::jsonb end
    || case when value ->> 'whatsapp' in ('22370000000', '21600000000') then '{ "whatsapp": "22363515582" }'::jsonb else '{}'::jsonb end
    || case when value ->> 'phone' in ('+223 70 00 00 00', '+216 00 000 000') then '{ "phone": "+223 63 51 55 82" }'::jsonb else '{}'::jsonb end
    || case when value ? 'phones' then '{}'::jsonb else '{ "phones": ["+223 63 51 55 82", "+223 74 05 86 18"] }'::jsonb end
    || case when value ->> 'email' in ('contact@example.com', 'contact@example.tn') then '{ "email": "diarraousmane719@gmail.com" }'::jsonb else '{}'::jsonb end
    || case when value -> 'address' ->> 'street' in ('Rue 311, ACI 2000', 'Avenue Habib Bourguiba')
         then jsonb_build_object('address', jsonb_build_object('street', '', 'district', 'N''Tabacoro', 'city', 'Bamako')) else '{}'::jsonb end
    || case when value -> 'hours' in (
              '[{ "days": "Lundi – Samedi", "time": "08:30 – 20:00" }, { "days": "Dimanche", "time": "10:00 – 14:00" }]'::jsonb,
              '[{ "days": "Lundi – Samedi", "time": "09:00 – 20:00" }, { "days": "Dimanche", "time": "10:00 – 14:00" }]'::jsonb)
         then '{ "hours": [{ "days": "Tous les jours", "time": "8h – 21h" }] }'::jsonb else '{}'::jsonb end
    || case when value ? 'slogan' then '{}'::jsonb else '{ "slogan": "Vendre avec passion, servir avec excellence.", "since": 2018 }'::jsonb end
    || case when value ? 'social' then '{}'::jsonb
         else '{ "social": { "facebook": "https://www.facebook.com/share/14yBZGGk9Mi/?mibextid=wwXIfr", "tiktok": "https://www.tiktok.com/@mobile__empire" } }'::jsonb end
  where key = 'store';


-- #############################################################################
-- # migrations/20261125001000_facebook.sql
-- #############################################################################
-- =============================================================================
-- 10 · Mise à jour d'après la page Facebook de Mobile Empire
-- =============================================================================
-- Rejouable. Infos du magasin (clé « store ») modifiées seulement si elles
-- contiennent encore les valeurs posées par la migration 9 : une saisie du
-- commerçant n'est jamais écrasée.
-- TODO client : second numéro (73 92 31 35 ou 74 05 86 18) et horaires à confirmer.

update public.settings
  set value = value
    || case when value -> 'address' ->> 'street' = ''
         then jsonb_build_object('address', (value -> 'address') || jsonb_build_object('street', 'Près de l''école fondamentale'))
         else '{}'::jsonb end
    || case when value ? 'tagline' then '{}'::jsonb else '{ "tagline": "smartphone repair & E-commerce" }'::jsonb end
    || case when value ? 'description' then '{}'::jsonb
         else '{ "description": "Votre destination incontournable pour la réparation et la vente de matériel électronique à Bamako" }'::jsonb end
  where key = 'store';


-- #############################################################################
-- # migrations/20261125001100_storefront.sql
-- #############################################################################
-- =============================================================================
-- 11 · Site public branché sur la base : promotions et cadrage des photos
-- =============================================================================
-- Rejouable. Ajoute aux produits ce qui n'existait que dans data/products.ts :
--   tag            pastille libre (ex. « Promo »), affichée en or
--   free_delivery  livraison offerte : une commande qui contient ce produit
--                  ne paie pas la livraison (appliqué par place_order)
--   image_bg       couleur de fond (#rrggbb) : la photo est affichée en entier
--                  sur ce fond au lieu d'être recadrée ; null = recadrée
-- Tous modifiables dans /admin/produits.

alter table public.products add column if not exists tag text;
alter table public.products add column if not exists free_delivery boolean not null default false;
alter table public.products add column if not exists image_bg text;

alter table public.products drop constraint if exists products_tag_check;
alter table public.products add constraint products_tag_check check (tag is null or char_length(tag) between 1 and 24);
alter table public.products drop constraint if exists products_image_bg_check;
alter table public.products add constraint products_image_bg_check check (image_bg is null or image_bg ~ '^#[0-9a-fA-F]{6}$');

-- --- Création de commande : livraison offerte par produit ----------------------------
-- Identique à la migration 8, plus : si un produit de la commande a
-- free_delivery, la livraison à domicile est gratuite.

create or replace function public.place_order(p_customer jsonb, p_items jsonb, p_delivery text, p_payment text)
returns table (order_id uuid, order_number text, order_total numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_zone public.delivery_zones%rowtype;
  v_qty integer;
  v_price numeric;
  v_color text;
  v_storage text;
  v_lines jsonb := '[]'::jsonb;
  v_subtotal numeric := 0;
  v_fee numeric := 0;
  v_region text;
  v_delivery jsonb;
  v_payment jsonb;
  v_free_from numeric;
  v_offered boolean := false; -- un produit « livraison offerte » dans la commande
  v_order public.orders%rowtype;
begin
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 30 then
    raise exception 'invalid_items';
  end if;

  -- Mode de paiement : doit exister et être activé
  select value into v_payment from public.settings where key = 'payment';
  if not exists (
    select 1 from jsonb_array_elements(coalesce(v_payment -> 'methods', '[]'::jsonb)) m
    where m ->> 'id' = p_payment and coalesce((m ->> 'enabled')::boolean, false)
  ) then
    raise exception 'invalid_payment';
  end if;

  perform 1
    from public.products
    where id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e)
    order by id
    for update;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'qty')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'invalid_qty';
    end if;

    select * into v_product
      from public.products
      where id = (v_item ->> 'product_id')::uuid and is_active;
    if not found then
      raise exception 'product_unavailable';
    end if;

    v_color := nullif(v_item ->> 'color', '');
    v_storage := nullif(v_item ->> 'storage', '');

    v_price := v_product.price;
    if jsonb_array_length(coalesce(v_product.variants -> 'storage', '[]'::jsonb)) > 0 then
      select (s ->> 'price')::numeric into v_price
        from jsonb_array_elements(v_product.variants -> 'storage') s
        where s ->> 'label' = v_storage;
      if v_price is null then
        raise exception 'invalid_variant';
      end if;
    end if;

    if jsonb_array_length(coalesce(v_product.variants -> 'colors', '[]'::jsonb)) > 0
       and not exists (
         select 1 from jsonb_array_elements(v_product.variants -> 'colors') c where c ->> 'name' = v_color
       ) then
      raise exception 'invalid_variant';
    end if;

    if v_product.free_delivery then
      v_offered := true;
    end if;

    update public.products set stock = stock - v_qty where id = v_product.id and stock >= v_qty;
    if not found then
      raise exception 'insufficient_stock' using detail = v_product.name;
    end if;

    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id,
      'slug', v_product.slug,
      'name', v_product.name,
      'color', v_color,
      'storage', v_storage,
      'qty', v_qty,
      'price', round(v_price),
      'image', v_product.images[1]
    );
    v_subtotal := v_subtotal + round(v_price) * v_qty;
  end loop;

  -- Livraison
  select value into v_delivery from public.settings where key = 'delivery';
  if p_delivery = 'pickup' then
    if coalesce((v_delivery -> 'pickup' ->> 'enabled')::boolean, true) is not true then
      raise exception 'invalid_delivery';
    end if;
    v_fee := 0;
    v_region := coalesce(v_delivery -> 'pickup' ->> 'label', 'Retrait en magasin');
  elsif p_delivery = 'home' then
    select * into v_zone from public.delivery_zones where id = p_customer ->> 'zone_id' and is_active;
    if not found then
      raise exception 'invalid_zone';
    end if;
    v_fee := v_zone.fee;
    v_region := v_zone.name;
    v_free_from := (v_delivery ->> 'free_from')::numeric;
    if v_offered or (v_free_from is not null and v_subtotal >= v_free_from) then
      v_fee := 0;
    end if;
  else
    raise exception 'invalid_delivery';
  end if;

  insert into public.orders (
    customer_name, phone, region, city, address, delivery_method, payment_method,
    items, subtotal, delivery_fee, total, note
  ) values (
    trim(p_customer ->> 'name'),
    p_customer ->> 'phone',
    v_region,
    coalesce(trim(p_customer ->> 'city'), ''),
    case when p_delivery = 'pickup' then '' else coalesce(trim(p_customer ->> 'address'), '') end,
    p_delivery,
    p_payment,
    v_lines,
    v_subtotal,
    v_fee,
    v_subtotal + v_fee,
    nullif(trim(p_customer ->> 'note'), '')
  )
  returning * into v_order;

  return query select v_order.id, v_order.number, v_order.total;
end;
$$;

revoke all on function public.place_order(jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb, text, text) to service_role;


-- #############################################################################
-- # migrations/20261125001200_order_history.sql
-- #############################################################################
-- =============================================================================
-- 12 · Historique des statuts de commande (qui et quand)
-- =============================================================================
-- Rejouable. Chaque création de commande et chaque changement de statut est
-- journalisé par un déclencheur, côté base : l'historique ne dépend pas du code
-- de l'admin et ne peut pas être falsifié depuis l'API.
--   changed_by        identifiant de l'admin (auth.uid()), null pour le site
--   changed_by_email  e-mail lu dans le jeton de session, figé au moment du
--                     changement (lisible même si le compte est supprimé)

create table if not exists public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  changed_by uuid,
  changed_by_email text check (changed_by_email is null or char_length(changed_by_email) <= 320),
  created_at timestamptz not null default now()
);

create index if not exists order_status_history_order_idx on public.order_status_history (order_id, created_at);

-- --- Journalisation ----------------------------------------------------------------
-- security definer : le déclencheur écrit dans la table alors qu'aucun rôle de
-- l'API n'a le droit d'y insérer.

create or replace function public.log_order_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.order_status_history (order_id, from_status, to_status, created_at)
    values (new.id, null, new.status, new.created_at);
  elsif new.status is distinct from old.status then
    insert into public.order_status_history (order_id, from_status, to_status, changed_by, changed_by_email)
    values (new.id, old.status, new.status, (select auth.uid()), v_claims ->> 'email');
  end if;
  return null;
end;
$$;

revoke all on function public.log_order_status() from public, anon, authenticated;

drop trigger if exists orders_status_history on public.orders;
create trigger orders_status_history
  after insert or update of status on public.orders
  for each row execute function public.log_order_status();

-- Commandes antérieures : une ligne « création », plus l'état actuel s'il a changé
-- (auteur et date exacts inconnus). Seulement pour les commandes sans historique.
insert into public.order_status_history (order_id, from_status, to_status, created_at)
select o.id, null, 'nouvelle', o.created_at
from public.orders o
where not exists (select 1 from public.order_status_history h where h.order_id = o.id);

insert into public.order_status_history (order_id, from_status, to_status, created_at)
select o.id, 'nouvelle', o.status, o.updated_at
from public.orders o
where o.status <> 'nouvelle'
  and (select count(*) from public.order_status_history h where h.order_id = o.id) = 1;

-- --- Droits : lecture admin uniquement, aucune écriture via l'API ----------------------

alter table public.order_status_history enable row level security;

drop policy if exists "order_status_history_select_admin" on public.order_status_history;
create policy "order_status_history_select_admin" on public.order_status_history
  for select to authenticated
  using ((select public.is_admin()));

revoke all on table public.order_status_history from anon, authenticated;
grant select on table public.order_status_history to authenticated;
grant all on table public.order_status_history to service_role;


-- #############################################################################
-- # migrations/20261125001300_repair_requests.sql
-- #############################################################################
-- =============================================================================
-- 13 · Demandes de réparation (formulaire de devis de /reparation)
-- =============================================================================
-- Rejouable. Comme les commandes :
--   • aucune lecture ni écriture publique directe ; le site enregistre une
--     demande par le serveur Next.js (clé service_role), via
--     create_repair_request() qui revalide tout et limite les abus ;
--   • l'admin lit les demandes et ne modifie que le suivi (statut, prix du
--     devis, notes internes) : jamais les coordonnées saisies par le client.

do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where n.nspname = 'public' and t.typname = 'repair_status') then
    create type public.repair_status as enum ('nouvelle', 'devis_envoye', 'en_cours', 'prete', 'recuperee', 'annulee');
  end if;
end
$$;

create sequence if not exists public.repair_number_seq start with 1001;

create table if not exists public.repair_requests (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('REP-' || nextval('public.repair_number_seq')),
  customer_name text not null check (char_length(customer_name) between 2 and 80),
  phone text not null check (phone ~ '^[2-9][0-9]{7}$'), -- 8 chiffres maliens, sans l'indicatif +223
  device text not null check (char_length(device) between 2 and 80), -- modèle du téléphone
  issue text not null check (char_length(issue) between 3 and 1000), -- panne décrite par le client
  status public.repair_status not null default 'nouvelle',
  quote_amount numeric(12, 0) check (quote_amount is null or quote_amount between 0 and 10000000), -- FCFA
  internal_notes text not null default '' check (char_length(internal_notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists repair_requests_created_idx on public.repair_requests (created_at desc);
create index if not exists repair_requests_status_created_idx on public.repair_requests (status, created_at desc);
create index if not exists repair_requests_phone_created_idx on public.repair_requests (phone, created_at desc);

create or replace trigger repair_requests_updated_at
  before update on public.repair_requests
  for each row execute function public.set_updated_at();

-- --- Création (serveur uniquement) ---------------------------------------------------
-- p_request : { name, phone (8 chiffres), device, issue }
-- Erreurs : invalid_name, invalid_phone, invalid_device, invalid_issue,
-- too_many_requests (plus de 3 demandes en une heure pour ce numéro).

create or replace function public.create_repair_request(p_request jsonb)
returns table (request_id uuid, request_number text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := trim(coalesce(p_request ->> 'name', ''));
  v_phone text := coalesce(p_request ->> 'phone', '');
  v_device text := trim(coalesce(p_request ->> 'device', ''));
  v_issue text := trim(coalesce(p_request ->> 'issue', ''));
  v_row public.repair_requests%rowtype;
begin
  if char_length(v_name) not between 2 and 80 then raise exception 'invalid_name'; end if;
  if v_phone !~ '^[2-9][0-9]{7}$' then raise exception 'invalid_phone'; end if;
  if char_length(v_device) not between 2 and 80 then raise exception 'invalid_device'; end if;
  if char_length(v_issue) not between 3 and 1000 then raise exception 'invalid_issue'; end if;

  -- Anti-abus : un même numéro ne peut pas inonder la liste de l'atelier
  if (select count(*) from public.repair_requests
      where phone = v_phone and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'too_many_requests';
  end if;

  insert into public.repair_requests (customer_name, phone, device, issue)
  values (v_name, v_phone, v_device, v_issue)
  returning * into v_row;

  return query select v_row.id, v_row.number;
end;
$$;

revoke all on function public.create_repair_request(jsonb) from public, anon, authenticated;
grant execute on function public.create_repair_request(jsonb) to service_role;

-- --- Sécurité -----------------------------------------------------------------------------

alter table public.repair_requests enable row level security;

drop policy if exists "repair_requests_select_admin" on public.repair_requests;
create policy "repair_requests_select_admin" on public.repair_requests
  for select to authenticated
  using ((select public.is_admin()));

drop policy if exists "repair_requests_update_admin" on public.repair_requests;
create policy "repair_requests_update_admin" on public.repair_requests
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- GRANT au strict nécessaire : lecture et suivi (3 colonnes) pour l'admin,
-- rien pour les visiteurs, pas de suppression (une demande s'annule).
revoke all on table public.repair_requests from anon, authenticated;
grant select on table public.repair_requests to authenticated;
grant update (status, quote_amount, internal_notes) on table public.repair_requests to authenticated;
grant all on table public.repair_requests to service_role;

revoke all on sequence public.repair_number_seq from anon, authenticated;
grant usage, select on sequence public.repair_number_seq to service_role;


-- #############################################################################
-- # migrations/20261125001400_dashboard_repairs.sql
-- #############################################################################
-- =============================================================================
-- 14 · Tableau de bord : commandes et demandes de réparation
-- =============================================================================
-- Rejouable. Remplace admin_dashboard_stats() (migration 7) : même résultat pour
-- les commandes, plus un bloc « repairs » (demandes à traiter par statut et
-- demandes reçues par période). Toujours security invoker (RLS des tables
-- appliquée) et refus explicite pour un non-admin. Périodes à l'heure de Bamako.

create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_now timestamp := now() at time zone 'Africa/Bamako';
  v_day timestamp := date_trunc('day', v_now);
  v_week timestamp := date_trunc('week', v_now);
  v_month timestamp := date_trunc('month', v_now);
  v_orders jsonb;
  v_repairs jsonb;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with o as (
    select status, total, created_at at time zone 'Africa/Bamako' as local_at
    from public.orders
    -- commandes du mois + toutes celles encore à traiter (quelle que soit leur date)
    where created_at >= (v_month at time zone 'Africa/Bamako')
       or status in ('nouvelle', 'confirmee', 'expediee')
  )
  select jsonb_build_object(
    'today', jsonb_build_object(
      'orders', count(*) filter (where local_at >= v_day and status <> 'annulee'),
      'revenue', coalesce(sum(total) filter (where local_at >= v_day and status <> 'annulee'), 0)
    ),
    'week', jsonb_build_object(
      'orders', count(*) filter (where local_at >= v_week and status <> 'annulee'),
      'revenue', coalesce(sum(total) filter (where local_at >= v_week and status <> 'annulee'), 0)
    ),
    'month', jsonb_build_object(
      'orders', count(*) filter (where local_at >= v_month and status <> 'annulee'),
      'revenue', coalesce(sum(total) filter (where local_at >= v_month and status <> 'annulee'), 0),
      'collected', coalesce(sum(total) filter (where local_at >= v_month and status = 'livree'), 0),
      'cancelled', count(*) filter (where local_at >= v_month and status = 'annulee')
    ),
    'pending', jsonb_build_object(
      'nouvelle', count(*) filter (where status = 'nouvelle'),
      'confirmee', count(*) filter (where status = 'confirmee'),
      'expediee', count(*) filter (where status = 'expediee')
    )
  )
  into v_orders
  from o;

  with r as (
    select status, created_at at time zone 'Africa/Bamako' as local_at
    from public.repair_requests
    where created_at >= (v_month at time zone 'Africa/Bamako')
       or status in ('nouvelle', 'devis_envoye', 'en_cours', 'prete')
  )
  select jsonb_build_object(
    'pending', jsonb_build_object(
      'nouvelle', count(*) filter (where status = 'nouvelle'),
      'devis_envoye', count(*) filter (where status = 'devis_envoye'),
      'en_cours', count(*) filter (where status = 'en_cours'),
      'prete', count(*) filter (where status = 'prete')
    ),
    'received', jsonb_build_object(
      'today', count(*) filter (where local_at >= v_day),
      'week', count(*) filter (where local_at >= v_week),
      'month', count(*) filter (where local_at >= v_month)
    )
  )
  into v_repairs
  from r;

  return v_orders || jsonb_build_object('repairs', v_repairs, 'generated_at', now());
end;
$$;

revoke all on function public.admin_dashboard_stats() from public, anon;
grant execute on function public.admin_dashboard_stats() to authenticated, service_role;


-- #############################################################################
-- # migrations/20261125001500_products_admin.sql
-- #############################################################################
-- =============================================================================
-- 15 · Gestion des produits : prix promo datés, prix à renseigner
-- =============================================================================
-- Rejouable.
--   promo_price      prix pendant la promotion (strictement inférieur au prix)
--   promo_starts_at  début facultatif (null = tout de suite)
--   promo_ends_at    fin facultative (null = sans fin)
-- Le site affiche le prix normal barré et le pourcentage ; place_order facture
-- le prix promo seulement pendant ses dates (jamais le prix du navigateur).
-- old_price ne sert plus qu'aux capacités (variants.storage).

alter table public.products add column if not exists promo_price numeric(12, 0);
alter table public.products add column if not exists promo_starts_at timestamptz;
alter table public.products add column if not exists promo_ends_at timestamptz;

alter table public.products drop constraint if exists products_promo_price_check;
alter table public.products add constraint products_promo_price_check
  check (promo_price is null or (promo_price >= 0 and promo_price < price));
alter table public.products drop constraint if exists products_promo_dates_check;
alter table public.products add constraint products_promo_dates_check
  check (promo_starts_at is null or promo_ends_at is null or promo_ends_at > promo_starts_at);

-- Anciens « prix barrés » (prix réduit dans price, prix normal dans old_price) :
-- deviennent une promotion sans dates. Une fois convertis, old_price est vidé :
-- relancer la migration ne change plus rien.
update public.products
  set price = old_price, promo_price = price, old_price = null
  where old_price is not null and old_price > price and promo_price is null
    and jsonb_array_length(coalesce(variants -> 'storage', '[]'::jsonb)) = 0;

create index if not exists products_promo_idx on public.products (promo_ends_at) where promo_price is not null;

-- --- Prix en cours d'un produit (hors capacités) -------------------------------------

create or replace function public.product_current_price(p public.products)
returns numeric
language sql
stable
set search_path = ''
as $$
  select case
    when p.promo_price is not null
         and (p.promo_starts_at is null or p.promo_starts_at <= now())
         and (p.promo_ends_at is null or p.promo_ends_at > now())
      then p.promo_price
    else p.price
  end;
$$;

revoke all on function public.product_current_price(public.products) from public, anon, authenticated;
grant execute on function public.product_current_price(public.products) to service_role;

-- --- Création de commande : prix promo et produits sans prix ---------------------------
-- Identique à la migration 11, plus : prix promo appliqué pendant ses dates ;
-- un produit à 0 FCFA (prix à renseigner) est refusé (product_unavailable).

create or replace function public.place_order(p_customer jsonb, p_items jsonb, p_delivery text, p_payment text)
returns table (order_id uuid, order_number text, order_total numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_zone public.delivery_zones%rowtype;
  v_qty integer;
  v_price numeric;
  v_color text;
  v_storage text;
  v_lines jsonb := '[]'::jsonb;
  v_subtotal numeric := 0;
  v_fee numeric := 0;
  v_region text;
  v_delivery jsonb;
  v_payment jsonb;
  v_free_from numeric;
  v_offered boolean := false; -- un produit « livraison offerte » dans la commande
  v_order public.orders%rowtype;
begin
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 30 then
    raise exception 'invalid_items';
  end if;

  -- Mode de paiement : doit exister et être activé
  select value into v_payment from public.settings where key = 'payment';
  if not exists (
    select 1 from jsonb_array_elements(coalesce(v_payment -> 'methods', '[]'::jsonb)) m
    where m ->> 'id' = p_payment and coalesce((m ->> 'enabled')::boolean, false)
  ) then
    raise exception 'invalid_payment';
  end if;

  perform 1
    from public.products
    where id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e)
    order by id
    for update;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'qty')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'invalid_qty';
    end if;

    select * into v_product
      from public.products
      where id = (v_item ->> 'product_id')::uuid and is_active;
    if not found then
      raise exception 'product_unavailable';
    end if;

    v_color := nullif(v_item ->> 'color', '');
    v_storage := nullif(v_item ->> 'storage', '');

    -- Prix : capacité choisie, sinon prix promo s'il est en cours, sinon prix normal
    v_price := public.product_current_price(v_product);
    if jsonb_array_length(coalesce(v_product.variants -> 'storage', '[]'::jsonb)) > 0 then
      select (s ->> 'price')::numeric into v_price
        from jsonb_array_elements(v_product.variants -> 'storage') s
        where s ->> 'label' = v_storage;
      if v_price is null then
        raise exception 'invalid_variant';
      end if;
    end if;

    if jsonb_array_length(coalesce(v_product.variants -> 'colors', '[]'::jsonb)) > 0
       and not exists (
         select 1 from jsonb_array_elements(v_product.variants -> 'colors') c where c ->> 'name' = v_color
       ) then
      raise exception 'invalid_variant';
    end if;

    -- Produit sans prix (« Prix à renseigner ») : jamais vendu
    if v_price is null or v_price <= 0 then
      raise exception 'product_unavailable';
    end if;

    if v_product.free_delivery then
      v_offered := true;
    end if;

    update public.products set stock = stock - v_qty where id = v_product.id and stock >= v_qty;
    if not found then
      raise exception 'insufficient_stock' using detail = v_product.name;
    end if;

    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id,
      'slug', v_product.slug,
      'name', v_product.name,
      'color', v_color,
      'storage', v_storage,
      'qty', v_qty,
      'price', round(v_price),
      'image', v_product.images[1]
    );
    v_subtotal := v_subtotal + round(v_price) * v_qty;
  end loop;

  -- Livraison
  select value into v_delivery from public.settings where key = 'delivery';
  if p_delivery = 'pickup' then
    if coalesce((v_delivery -> 'pickup' ->> 'enabled')::boolean, true) is not true then
      raise exception 'invalid_delivery';
    end if;
    v_fee := 0;
    v_region := coalesce(v_delivery -> 'pickup' ->> 'label', 'Retrait en magasin');
  elsif p_delivery = 'home' then
    select * into v_zone from public.delivery_zones where id = p_customer ->> 'zone_id' and is_active;
    if not found then
      raise exception 'invalid_zone';
    end if;
    v_fee := v_zone.fee;
    v_region := v_zone.name;
    v_free_from := (v_delivery ->> 'free_from')::numeric;
    if v_offered or (v_free_from is not null and v_subtotal >= v_free_from) then
      v_fee := 0;
    end if;
  else
    raise exception 'invalid_delivery';
  end if;

  insert into public.orders (
    customer_name, phone, region, city, address, delivery_method, payment_method,
    items, subtotal, delivery_fee, total, note
  ) values (
    trim(p_customer ->> 'name'),
    p_customer ->> 'phone',
    v_region,
    coalesce(trim(p_customer ->> 'city'), ''),
    case when p_delivery = 'pickup' then '' else coalesce(trim(p_customer ->> 'address'), '') end,
    p_delivery,
    p_payment,
    v_lines,
    v_subtotal,
    v_fee,
    v_subtotal + v_fee,
    nullif(trim(p_customer ->> 'note'), '')
  )
  returning * into v_order;

  return query select v_order.id, v_order.number, v_order.total;
end;
$$;

revoke all on function public.place_order(jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb, text, text) to service_role;


-- #############################################################################
-- # migrations/20261125001600_categories_admin.sql
-- #############################################################################
-- =============================================================================
-- 16 · Catégories : masquage, suppression protégée
-- =============================================================================
-- Rejouable.
--   is_active  false = catégorie masquée : absente du menu et de la boutique,
--              ses produits ne sont plus visibles ni commandables.
-- Une catégorie qui contient encore des produits ne peut plus être supprimée
-- (on delete restrict) : il faut d'abord déplacer ses produits, ou la masquer.

alter table public.categories add column if not exists is_active boolean not null default true;

alter table public.products drop constraint if exists products_category_id_fkey;
alter table public.products add constraint products_category_id_fkey
  foreign key (category_id) references public.categories (id) on delete restrict;

-- --- Lecture publique : catégories visibles, produits des catégories visibles --------

drop policy if exists "categories_select_public" on public.categories;
create policy "categories_select_public" on public.categories
  for select to anon, authenticated
  using (is_active or (select public.is_admin()));

drop policy if exists "products_select_public" on public.products;
create policy "products_select_public" on public.products
  for select to anon, authenticated
  using (
    (is_active and (category_id is null
                    or exists (select 1 from public.categories c where c.id = category_id and c.is_active)))
    or (select public.is_admin())
  );

-- --- Création de commande : refuse les produits d'une catégorie masquée --------------
-- Identique à la migration 15, sauf la recherche du produit.

create or replace function public.place_order(p_customer jsonb, p_items jsonb, p_delivery text, p_payment text)
returns table (order_id uuid, order_number text, order_total numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_zone public.delivery_zones%rowtype;
  v_qty integer;
  v_price numeric;
  v_color text;
  v_storage text;
  v_lines jsonb := '[]'::jsonb;
  v_subtotal numeric := 0;
  v_fee numeric := 0;
  v_region text;
  v_delivery jsonb;
  v_payment jsonb;
  v_free_from numeric;
  v_offered boolean := false; -- un produit « livraison offerte » dans la commande
  v_order public.orders%rowtype;
begin
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 30 then
    raise exception 'invalid_items';
  end if;

  -- Mode de paiement : doit exister et être activé
  select value into v_payment from public.settings where key = 'payment';
  if not exists (
    select 1 from jsonb_array_elements(coalesce(v_payment -> 'methods', '[]'::jsonb)) m
    where m ->> 'id' = p_payment and coalesce((m ->> 'enabled')::boolean, false)
  ) then
    raise exception 'invalid_payment';
  end if;

  perform 1
    from public.products
    where id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e)
    order by id
    for update;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'qty')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'invalid_qty';
    end if;

    select * into v_product
      from public.products p
      where p.id = (v_item ->> 'product_id')::uuid and p.is_active
        and (p.category_id is null
             or exists (select 1 from public.categories c where c.id = p.category_id and c.is_active));
    if not found then
      raise exception 'product_unavailable';
    end if;

    v_color := nullif(v_item ->> 'color', '');
    v_storage := nullif(v_item ->> 'storage', '');

    -- Prix : capacité choisie, sinon prix promo s'il est en cours, sinon prix normal
    v_price := public.product_current_price(v_product);
    if jsonb_array_length(coalesce(v_product.variants -> 'storage', '[]'::jsonb)) > 0 then
      select (s ->> 'price')::numeric into v_price
        from jsonb_array_elements(v_product.variants -> 'storage') s
        where s ->> 'label' = v_storage;
      if v_price is null then
        raise exception 'invalid_variant';
      end if;
    end if;

    if jsonb_array_length(coalesce(v_product.variants -> 'colors', '[]'::jsonb)) > 0
       and not exists (
         select 1 from jsonb_array_elements(v_product.variants -> 'colors') c where c ->> 'name' = v_color
       ) then
      raise exception 'invalid_variant';
    end if;

    -- Produit sans prix (« Prix à renseigner ») : jamais vendu
    if v_price is null or v_price <= 0 then
      raise exception 'product_unavailable';
    end if;

    if v_product.free_delivery then
      v_offered := true;
    end if;

    update public.products set stock = stock - v_qty where id = v_product.id and stock >= v_qty;
    if not found then
      raise exception 'insufficient_stock' using detail = v_product.name;
    end if;

    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id,
      'slug', v_product.slug,
      'name', v_product.name,
      'color', v_color,
      'storage', v_storage,
      'qty', v_qty,
      'price', round(v_price),
      'image', v_product.images[1]
    );
    v_subtotal := v_subtotal + round(v_price) * v_qty;
  end loop;

  -- Livraison
  select value into v_delivery from public.settings where key = 'delivery';
  if p_delivery = 'pickup' then
    if coalesce((v_delivery -> 'pickup' ->> 'enabled')::boolean, true) is not true then
      raise exception 'invalid_delivery';
    end if;
    v_fee := 0;
    v_region := coalesce(v_delivery -> 'pickup' ->> 'label', 'Retrait en magasin');
  elsif p_delivery = 'home' then
    select * into v_zone from public.delivery_zones where id = p_customer ->> 'zone_id' and is_active;
    if not found then
      raise exception 'invalid_zone';
    end if;
    v_fee := v_zone.fee;
    v_region := v_zone.name;
    v_free_from := (v_delivery ->> 'free_from')::numeric;
    if v_offered or (v_free_from is not null and v_subtotal >= v_free_from) then
      v_fee := 0;
    end if;
  else
    raise exception 'invalid_delivery';
  end if;

  insert into public.orders (
    customer_name, phone, region, city, address, delivery_method, payment_method,
    items, subtotal, delivery_fee, total, note
  ) values (
    trim(p_customer ->> 'name'),
    p_customer ->> 'phone',
    v_region,
    coalesce(trim(p_customer ->> 'city'), ''),
    case when p_delivery = 'pickup' then '' else coalesce(trim(p_customer ->> 'address'), '') end,
    p_delivery,
    p_payment,
    v_lines,
    v_subtotal,
    v_fee,
    v_subtotal + v_fee,
    nullif(trim(p_customer ->> 'note'), '')
  )
  returning * into v_order;

  return query select v_order.id, v_order.number, v_order.total;
end;
$$;

revoke all on function public.place_order(jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb, text, text) to service_role;


-- #############################################################################
-- # migrations/20261125001700_promotions.sql
-- #############################################################################
-- =============================================================================
-- 17 · Promotions et codes promo
-- =============================================================================
-- Rejouable.
--   promotions   remise en % ou en FCFA sur un produit, une catégorie ou tout le
--                site, avec dates facultatives. Lisible par le public (le site
--                affiche les prix remisés), modifiable par l'admin seul.
--   promo_codes  codes saisis par le client (ex. BIENVENUE10) : % ou montant,
--                minimum de commande, nombre d'utilisations, expiration.
--                Jamais lisibles par le public : vérifiés par place_order et
--                check_promo_code (clé de service uniquement).
-- Règle de prix (identique dans lib/catalog.ts) : prix de base = capacité choisie
-- ou prix normal ; prix payé = le plus bas entre la promo du produit et la
-- meilleure promotion en cours (pas de cumul). Pourcentage arrondi aux 5 FCFA.
-- Commandes : promo_code et discount ; total = sous-total − remise + livraison.

create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  kind text not null check (kind in ('percent', 'amount')),
  value numeric(12, 0) not null check (value > 0),
  scope text not null check (scope in ('all', 'category', 'product')),
  category_id uuid references public.categories (id) on delete cascade,
  product_id uuid references public.products (id) on delete cascade,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint promotions_percent_check check (kind <> 'percent' or value <= 90),
  constraint promotions_target_check check (
    (scope = 'all' and category_id is null and product_id is null)
    or (scope = 'category' and category_id is not null and product_id is null)
    or (scope = 'product' and product_id is not null and category_id is null)
  ),
  constraint promotions_dates_check check (starts_at is null or ends_at is null or ends_at > starts_at)
);

create index if not exists promotions_active_idx on public.promotions (is_active, ends_at);

create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{3,30}$'),
  kind text not null check (kind in ('percent', 'amount')),
  value numeric(12, 0) not null check (value > 0),
  min_order numeric(12, 0) not null default 0 check (min_order >= 0),
  max_uses integer check (max_uses is null or max_uses > 0),
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint promo_codes_percent_check check (kind <> 'percent' or value <= 90),
  constraint promo_codes_dates_check check (starts_at is null or expires_at is null or expires_at > starts_at)
);

alter table public.orders add column if not exists promo_code text check (promo_code is null or char_length(promo_code) <= 30);
alter table public.orders add column if not exists discount numeric(10, 3) not null default 0 check (discount >= 0);
create index if not exists orders_promo_code_idx on public.orders (promo_code) where promo_code is not null;

-- --- Sécurité ------------------------------------------------------------------------

alter table public.promotions enable row level security;
alter table public.promo_codes enable row level security;

drop policy if exists "promotions_select_public" on public.promotions;
create policy "promotions_select_public" on public.promotions
  for select to anon, authenticated
  using (is_active or (select public.is_admin()));

drop policy if exists "promotions_insert_admin" on public.promotions;
create policy "promotions_insert_admin" on public.promotions
  for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists "promotions_update_admin" on public.promotions;
create policy "promotions_update_admin" on public.promotions
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "promotions_delete_admin" on public.promotions;
create policy "promotions_delete_admin" on public.promotions
  for delete to authenticated
  using ((select public.is_admin()));

drop policy if exists "promo_codes_admin" on public.promo_codes;
create policy "promo_codes_admin" on public.promo_codes
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

revoke all on table public.promotions, public.promo_codes from public, anon, authenticated;
grant select on table public.promotions to anon;
grant select, insert, update, delete on table public.promotions, public.promo_codes to authenticated;
grant all on table public.promotions, public.promo_codes to service_role;

-- --- Prix après promotion ------------------------------------------------------------

create or replace function public.promo_discounted(p_base numeric, p_kind text, p_value numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_kind = 'percent' then round(p_base * (100 - p_value) / 100 / 5) * 5
    else p_base - p_value
  end;
$$;

-- Meilleur prix d'un produit parmi les promotions en cours (p_base si aucune).
create or replace function public.campaign_price(p public.products, p_base numeric)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(min(d.price), p_base)
  from (
    select public.promo_discounted(p_base, pr.kind, pr.value) as price
    from public.promotions pr
    where pr.is_active
      and (pr.starts_at is null or pr.starts_at <= now())
      and (pr.ends_at is null or pr.ends_at > now())
      and (pr.scope = 'all'
           or (pr.scope = 'category' and pr.category_id = p.category_id)
           or (pr.scope = 'product' and pr.product_id = p.id))
  ) d
  where d.price > 0 and d.price < p_base;
$$;

revoke all on function public.promo_discounted(numeric, text, numeric) from public, anon, authenticated;
revoke all on function public.campaign_price(public.products, numeric) from public, anon, authenticated;
grant execute on function public.promo_discounted(numeric, text, numeric) to service_role;
grant execute on function public.campaign_price(public.products, numeric) to service_role;

-- --- Vérification d'un code depuis le panier (clé de service) -------------------------
-- Renvoie le type, la valeur et le minimum (le panier calcule la remise affichée) ;
-- place_order refait toutes les vérifications au moment de la commande.

create or replace function public.check_promo_code(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_pc public.promo_codes%rowtype;
begin
  select * into v_pc from public.promo_codes where code = v_code;
  if not found or not v_pc.is_active or (v_pc.starts_at is not null and v_pc.starts_at > now()) then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if v_pc.expires_at is not null and v_pc.expires_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;
  if v_pc.max_uses is not null
     and (select count(*) from public.orders o where o.promo_code = v_code and o.status <> 'annulee') >= v_pc.max_uses then
    return jsonb_build_object('ok', false, 'reason', 'used_up');
  end if;
  return jsonb_build_object('ok', true, 'code', v_pc.code, 'kind', v_pc.kind, 'value', v_pc.value, 'min_order', v_pc.min_order);
end;
$$;

revoke all on function public.check_promo_code(text) from public, anon, authenticated;
grant execute on function public.check_promo_code(text) to service_role;

-- --- Création de commande : promotions et code promo ---------------------------------
-- Identique à la migration 16, plus : promotions en cours, code promo
-- (p_customer.promo_code), colonnes promo_code et discount.

create or replace function public.place_order(p_customer jsonb, p_items jsonb, p_delivery text, p_payment text)
returns table (order_id uuid, order_number text, order_total numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_zone public.delivery_zones%rowtype;
  v_qty integer;
  v_price numeric;
  v_color text;
  v_storage text;
  v_lines jsonb := '[]'::jsonb;
  v_subtotal numeric := 0;
  v_fee numeric := 0;
  v_region text;
  v_delivery jsonb;
  v_payment jsonb;
  v_free_from numeric;
  v_offered boolean := false; -- un produit « livraison offerte » dans la commande
  v_order public.orders%rowtype;
  v_base numeric;
  v_code text;
  v_pc public.promo_codes%rowtype;
  v_discount numeric := 0;
begin
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 30 then
    raise exception 'invalid_items';
  end if;

  -- Mode de paiement : doit exister et être activé
  select value into v_payment from public.settings where key = 'payment';
  if not exists (
    select 1 from jsonb_array_elements(coalesce(v_payment -> 'methods', '[]'::jsonb)) m
    where m ->> 'id' = p_payment and coalesce((m ->> 'enabled')::boolean, false)
  ) then
    raise exception 'invalid_payment';
  end if;

  perform 1
    from public.products
    where id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e)
    order by id
    for update;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'qty')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'invalid_qty';
    end if;

    select * into v_product
      from public.products p
      where p.id = (v_item ->> 'product_id')::uuid and p.is_active
        and (p.category_id is null
             or exists (select 1 from public.categories c where c.id = p.category_id and c.is_active));
    if not found then
      raise exception 'product_unavailable';
    end if;

    v_color := nullif(v_item ->> 'color', '');
    v_storage := nullif(v_item ->> 'storage', '');

    -- Prix : capacité choisie, sinon prix promo s'il est en cours, sinon prix normal
    v_price := public.product_current_price(v_product);
    if jsonb_array_length(coalesce(v_product.variants -> 'storage', '[]'::jsonb)) > 0 then
      select (s ->> 'price')::numeric into v_price
        from jsonb_array_elements(v_product.variants -> 'storage') s
        where s ->> 'label' = v_storage;
      if v_price is null then
        raise exception 'invalid_variant';
      end if;
    end if;

    if jsonb_array_length(coalesce(v_product.variants -> 'colors', '[]'::jsonb)) > 0
       and not exists (
         select 1 from jsonb_array_elements(v_product.variants -> 'colors') c where c ->> 'name' = v_color
       ) then
      raise exception 'invalid_variant';
    end if;

    -- Promotion (produit, catégorie ou tout le site) : le meilleur prix l'emporte, sans cumul
    v_base := case when jsonb_array_length(coalesce(v_product.variants -> 'storage', '[]'::jsonb)) > 0
                   then v_price else v_product.price end;
    if v_base is not null and v_base > 0 then
      v_price := least(v_price, public.campaign_price(v_product, v_base));
    end if;

    -- Produit sans prix (« Prix à renseigner ») : jamais vendu
    if v_price is null or v_price <= 0 then
      raise exception 'product_unavailable';
    end if;

    if v_product.free_delivery then
      v_offered := true;
    end if;

    update public.products set stock = stock - v_qty where id = v_product.id and stock >= v_qty;
    if not found then
      raise exception 'insufficient_stock' using detail = v_product.name;
    end if;

    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id,
      'slug', v_product.slug,
      'name', v_product.name,
      'color', v_color,
      'storage', v_storage,
      'qty', v_qty,
      'price', round(v_price),
      'image', v_product.images[1]
    );
    v_subtotal := v_subtotal + round(v_price) * v_qty;
  end loop;

  -- Code promo (facultatif) : vérifié ici, jamais calculé par le navigateur.
  -- Utilisations = commandes non annulées portant ce code (annuler rend l'utilisation).
  v_code := upper(nullif(trim(coalesce(p_customer ->> 'promo_code', '')), ''));
  if v_code is not null then
    select * into v_pc from public.promo_codes where code = v_code for update;
    if not found or not v_pc.is_active or (v_pc.starts_at is not null and v_pc.starts_at > now()) then
      raise exception 'promo_code_invalid';
    end if;
    if v_pc.expires_at is not null and v_pc.expires_at <= now() then
      raise exception 'promo_code_expired';
    end if;
    if v_subtotal < v_pc.min_order then
      raise exception 'promo_code_min_order' using detail = v_pc.min_order::text;
    end if;
    if v_pc.max_uses is not null
       and (select count(*) from public.orders o where o.promo_code = v_code and o.status <> 'annulee') >= v_pc.max_uses then
      raise exception 'promo_code_used_up';
    end if;
    v_discount := case v_pc.kind
      when 'percent' then round(v_subtotal * v_pc.value / 100)
      else least(v_pc.value, v_subtotal)
    end;
  end if;

  -- Livraison (le seuil « offerte dès » porte sur le montant après remise)
  select value into v_delivery from public.settings where key = 'delivery';
  if p_delivery = 'pickup' then
    if coalesce((v_delivery -> 'pickup' ->> 'enabled')::boolean, true) is not true then
      raise exception 'invalid_delivery';
    end if;
    v_fee := 0;
    v_region := coalesce(v_delivery -> 'pickup' ->> 'label', 'Retrait en magasin');
  elsif p_delivery = 'home' then
    select * into v_zone from public.delivery_zones where id = p_customer ->> 'zone_id' and is_active;
    if not found then
      raise exception 'invalid_zone';
    end if;
    v_fee := v_zone.fee;
    v_region := v_zone.name;
    v_free_from := (v_delivery ->> 'free_from')::numeric;
    if v_offered or (v_free_from is not null and v_subtotal - v_discount >= v_free_from) then
      v_fee := 0;
    end if;
  else
    raise exception 'invalid_delivery';
  end if;

  insert into public.orders (
    customer_name, phone, region, city, address, delivery_method, payment_method,
    items, subtotal, delivery_fee, total, note, promo_code, discount
  ) values (
    trim(p_customer ->> 'name'),
    p_customer ->> 'phone',
    v_region,
    coalesce(trim(p_customer ->> 'city'), ''),
    case when p_delivery = 'pickup' then '' else coalesce(trim(p_customer ->> 'address'), '') end,
    p_delivery,
    p_payment,
    v_lines,
    v_subtotal,
    v_fee,
    v_subtotal - v_discount + v_fee,
    nullif(trim(p_customer ->> 'note'), ''),
    case when v_discount > 0 then v_code end,
    v_discount
  )
  returning * into v_order;

  return query select v_order.id, v_order.number, v_order.total;
end;
$$;

revoke all on function public.place_order(jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb, text, text) to service_role;


-- #############################################################################
-- # migrations/20261125001800_stock.sql
-- #############################################################################
-- =============================================================================
-- 18 · Stock : seuil d'alerte réglable, historique des mouvements
-- =============================================================================
-- Rejouable.
--   settings.stock          { "low_threshold": 3 } : alerte « stock faible » de l'admin.
--   stock_movements         une ligne par changement de stock, écrite par un
--                           déclencheur (jamais par l'API) : qui, quand, combien,
--                           pourquoi. Lecture réservée à l'admin.
-- Motif déduit du contexte :
--   vente       place_order (requête avec la clé de service) ;
--   annulation  commande annulée (stock rendu par orders_restock_on_cancel) ;
--   reprise     commande annulée puis réactivée (stock repris) ;
--   ajustement  modification dans l'admin (motif libre via admin_set_stock) ;
--   creation    produit créé avec du stock.

insert into public.settings (key, value) values ('stock', '{"low_threshold": 3}'::jsonb)
on conflict (key) do nothing;

create table if not exists public.stock_movements (
  id bigint generated always as identity primary key,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,
  delta integer not null,
  stock_after integer not null,
  reason text not null check (reason in ('vente', 'annulation', 'reprise', 'ajustement', 'creation')),
  note text check (note is null or char_length(note) <= 200),
  actor text check (actor is null or char_length(actor) <= 200),
  created_at timestamptz not null default now()
);

create index if not exists stock_movements_created_idx on public.stock_movements (created_at desc);
create index if not exists stock_movements_product_idx on public.stock_movements (product_id, created_at desc);

alter table public.stock_movements enable row level security;

drop policy if exists "stock_movements_select_admin" on public.stock_movements;
create policy "stock_movements_select_admin" on public.stock_movements
  for select to authenticated
  using ((select public.is_admin()));

revoke all on table public.stock_movements from public, anon, authenticated;
grant select on table public.stock_movements to authenticated;
grant all on table public.stock_movements to service_role;

-- --- Déclencheur : journal des mouvements ----------------------------------------------

create or replace function public.log_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  v_email text := v_claims ->> 'email';
  v_reason text;
  v_actor text;
  v_note text := nullif(trim(coalesce(current_setting('app.stock_note', true), '')), '');
begin
  if tg_op = 'INSERT' then
    if new.stock > 0 then
      insert into public.stock_movements (product_id, product_name, delta, stock_after, reason, note, actor)
      values (new.id, new.name, new.stock, new.stock, 'creation', null, coalesce(v_email, 'Système'));
    end if;
    return new;
  end if;

  if new.stock = old.stock then
    return new;
  end if;

  if pg_trigger_depth() > 1 then
    -- Changement fait par un autre déclencheur : annulation / réactivation d'une commande
    v_reason := case when new.stock > old.stock then 'annulation' else 'reprise' end;
    v_actor := coalesce(v_email, 'Système');
  elsif coalesce(v_claims ->> 'role', '') = 'service_role' then
    v_reason := 'vente';
    v_actor := 'Commande en ligne';
  else
    v_reason := 'ajustement';
    v_actor := coalesce(v_email, 'Éditeur SQL Supabase');
  end if;

  insert into public.stock_movements (product_id, product_name, delta, stock_after, reason, note, actor)
  values (new.id, new.name, new.stock - old.stock, new.stock, v_reason, left(v_note, 200), left(v_actor, 200));
  return new;
end;
$$;

revoke all on function public.log_stock_movement() from public, anon, authenticated;

drop trigger if exists products_stock_log on public.products;
create trigger products_stock_log
  after insert or update of stock on public.products
  for each row execute function public.log_stock_movement();

-- --- Ajustement avec motif (admin) -----------------------------------------------------
-- security invoker : la RLS et les droits de l'admin s'appliquent à la mise à jour.

create or replace function public.admin_set_stock(p_product uuid, p_stock integer, p_note text default null)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_stock is null or p_stock < 0 or p_stock > 100000 then
    raise exception 'invalid_stock';
  end if;
  perform set_config('app.stock_note', coalesce(left(trim(p_note), 200), ''), true);
  update public.products set stock = p_stock where id = p_product;
  if not found then
    raise exception 'not_found';
  end if;
  perform set_config('app.stock_note', '', true);
  return p_stock;
end;
$$;

revoke all on function public.admin_set_stock(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.admin_set_stock(uuid, integer, text) to authenticated;


-- #############################################################################
-- # migrations/20261125001900_customers.sql
-- #############################################################################
-- =============================================================================
-- 19 · Clients : liste dérivée des commandes et des demandes de réparation
-- =============================================================================
-- Rejouable. Aucune table nouvelle : un client = un numéro de téléphone.
--   admin_customers(p_q, p_sort, p_limit)
--     nom le plus récent, téléphone, nombre de commandes (hors annulées), total
--     dépensé (commandes livrées ou en cours, hors annulées), nombre de demandes
--     de réparation, dernière activité.
-- security invoker : la RLS des commandes et des réparations s'applique, et
-- les non-admins sont refusés explicitement.

create index if not exists orders_phone_created_idx on public.orders (phone, created_at desc);

create or replace function public.admin_customers(p_q text default null, p_sort text default 'recent', p_limit integer default 200)
returns table (
  phone text,
  name text,
  orders_count bigint,
  total_spent numeric,
  repairs_count bigint,
  last_activity timestamptz
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_q text := nullif(trim(coalesce(p_q, '')), '');
  v_digits text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g');
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- « +223 76 12 34 56 », « 00223 76… » ou « 22376123456 » → recherche sans l'indicatif
  if coalesce(p_q, '') ~ '^\s*(\+|00)\s*223' then
    v_digits := regexp_replace(v_digits, '^(00)?223', '');
  elsif length(v_digits) > 8 and v_digits like '223%' then
    v_digits := substr(v_digits, 4);
  end if;

  return query
  with activity as (
    select o.phone, o.customer_name as name, o.created_at, 1 as is_order, 0 as is_repair,
           case when o.status <> 'annulee' then o.total else 0 end as spent,
           case when o.status <> 'annulee' then 1 else 0 end as counted
    from public.orders o
    union all
    select r.phone, r.customer_name, r.created_at, 0, 1, 0, 0
    from public.repair_requests r
  ),
  grouped as (
    select a.phone,
           (array_agg(a.name order by a.created_at desc))[1] as name,
           sum(a.counted)::bigint as orders_count,
           sum(a.spent) as total_spent,
           sum(a.is_repair)::bigint as repairs_count,
           max(a.created_at) as last_activity
    from activity a
    group by a.phone
  )
  select g.phone, g.name, g.orders_count, g.total_spent, g.repairs_count, g.last_activity
  from grouped g
  where v_q is null
     or (length(v_digits) >= 3 and g.phone like '%' || v_digits || '%')
     or g.name ilike '%' || v_q || '%'
  order by
    case when p_sort = 'depenses' then g.total_spent end desc nulls last,
    case when p_sort = 'commandes' then g.orders_count end desc nulls last,
    g.last_activity desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
end;
$$;

revoke all on function public.admin_customers(text, text, integer) from public, anon, authenticated;
grant execute on function public.admin_customers(text, text, integer) to authenticated;


-- #############################################################################
-- # migrations/20261125002000_team_roles.sql
-- #############################################################################
-- =============================================================================
-- 20 · Équipe : rôles Propriétaire, Gérant, Vendeur
-- =============================================================================
-- Rejouable.
--   admins.role   owner   (propriétaire) : tout, et seul à gérer l'équipe ;
--                 manager (gérant)       : tout, sauf l'équipe ;
--                 seller  (vendeur)      : commandes, réparations, stock.
-- Les comptes déjà présents deviennent propriétaires (défaut 'owner' : une
-- ligne ajoutée à la main dans le SQL Editor, comme au README étape 3, aussi).
--   is_admin()  = propriétaire ou gérant : toutes les règles existantes restent
--                 donc fermées aux vendeurs ;
--   is_staff()  = toute l'équipe : ouvre seulement commandes, réparations, stock ;
--   is_owner()  = propriétaire.
-- Gestion de l'équipe : fonctions owner_* (security definer, propriétaire seul).
-- Les propriétaires ne se modifient et ne se retirent que dans le SQL Editor.

alter table public.admins add column if not exists role text not null default 'owner';
alter table public.admins drop constraint if exists admins_role_check;
alter table public.admins add constraint admins_role_check check (role in ('owner', 'manager', 'seller'));

create or replace function public.staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.admins where user_id = auth.uid();
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = auth.uid() and role in ('owner', 'manager'));
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = auth.uid() and role = 'owner');
$$;

revoke all on function public.staff_role(), public.is_staff(), public.is_admin(), public.is_owner() from public;
grant execute on function public.staff_role(), public.is_staff(), public.is_admin(), public.is_owner() to anon, authenticated;

-- --- Vendeurs : commandes, réparations, stock ------------------------------------------

drop policy if exists "orders_select_admin" on public.orders;
create policy "orders_select_admin" on public.orders
  for select to authenticated
  using ((select public.is_staff()));

drop policy if exists "orders_update_admin" on public.orders;
create policy "orders_update_admin" on public.orders
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

drop policy if exists "order_status_history_select_admin" on public.order_status_history;
create policy "order_status_history_select_admin" on public.order_status_history
  for select to authenticated
  using ((select public.is_staff()));

drop policy if exists "repair_requests_select_admin" on public.repair_requests;
create policy "repair_requests_select_admin" on public.repair_requests
  for select to authenticated
  using ((select public.is_staff()));

drop policy if exists "repair_requests_update_admin" on public.repair_requests;
create policy "repair_requests_update_admin" on public.repair_requests
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

drop policy if exists "stock_movements_select_admin" on public.stock_movements;
create policy "stock_movements_select_admin" on public.stock_movements
  for select to authenticated
  using ((select public.is_staff()));

-- Lecture de tous les produits et catégories (page Stock), sans droit d'écriture
drop policy if exists "products_select_staff" on public.products;
create policy "products_select_staff" on public.products
  for select to authenticated
  using ((select public.is_staff()));

drop policy if exists "categories_select_staff" on public.categories;
create policy "categories_select_staff" on public.categories
  for select to authenticated
  using ((select public.is_staff()));

-- Ajustement du stock : toute l'équipe, et seulement la colonne stock.
-- security definer (les vendeurs n'ont aucun droit d'écriture sur products).
create or replace function public.admin_set_stock(p_product uuid, p_stock integer, p_note text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_stock is null or p_stock < 0 or p_stock > 100000 then
    raise exception 'invalid_stock';
  end if;
  perform set_config('app.stock_note', coalesce(left(trim(p_note), 200), ''), true);
  update public.products set stock = p_stock where id = p_product;
  if not found then
    raise exception 'not_found';
  end if;
  perform set_config('app.stock_note', '', true);
  return p_stock;
end;
$$;

revoke all on function public.admin_set_stock(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.admin_set_stock(uuid, integer, text) to authenticated;

-- --- Gestion de l'équipe (propriétaire) -------------------------------------------------

create or replace function public.owner_team()
returns table (user_id uuid, email text, role text, created_at timestamptz, last_sign_in_at timestamptz, is_me boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select a.user_id, u.email::text, a.role, a.created_at, u.last_sign_in_at, a.user_id = auth.uid()
    from public.admins a
    join auth.users u on u.id = a.user_id
    order by case a.role when 'owner' then 0 when 'manager' then 1 else 2 end, a.created_at;
end;
$$;

-- Ajoute (ou change le rôle d') un compte existant, retrouvé par son e-mail.
create or replace function public.owner_add_member(p_email text, p_role text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role not in ('manager', 'seller') then
    raise exception 'invalid_role';
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'user_not_found';
  end if;
  if exists (select 1 from public.admins where user_id = v_user and role = 'owner') then
    raise exception 'is_owner';
  end if;
  insert into public.admins (user_id, role) values (v_user, p_role)
  on conflict (user_id) do update set role = excluded.role;
  return v_user;
end;
$$;

create or replace function public.owner_set_role(p_user uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role not in ('manager', 'seller') then
    raise exception 'invalid_role';
  end if;
  update public.admins set role = p_role where user_id = p_user and role <> 'owner';
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;

create or replace function public.owner_remove_member(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.admins where user_id = p_user and role <> 'owner';
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;

revoke all on function public.owner_team(), public.owner_add_member(text, text), public.owner_set_role(uuid, text), public.owner_remove_member(uuid)
  from public, anon, authenticated;
grant execute on function public.owner_team(), public.owner_add_member(text, text), public.owner_set_role(uuid, text), public.owner_remove_member(uuid)
  to authenticated;

-- --- Infos de la boutique : lien Google Maps (itinéraire) -------------------------------
update public.settings
  set value = value || '{ "map_url": "https://maps.google.com/?q=N%27Tabacoro%2C+Bamako%2C+Mali" }'::jsonb
  where key = 'store' and not (value ? 'map_url');


-- #############################################################################
-- # migrations/20261126002100_activity_log.sql
-- #############################################################################
-- =============================================================================
-- 21 · Journal d'activité (propriétaire)
-- =============================================================================
-- Rejouable. Chaque ajout, modification ou suppression faite depuis l'admin
-- (requête avec le jeton d'un membre de l'équipe) est journalisée par un
-- déclencheur : qui, quand, quoi, et pour une modification les champs changés
-- (avant → après). Les ventes du site (clé de service) et le SQL Editor ne
-- sont pas journalisés ici (ventes : historique du stock et des commandes).
-- Lecture : propriétaire seul. Écriture : déclencheur seul (jamais l'API).

create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  actor_id uuid,
  actor_email text check (actor_email is null or char_length(actor_email) <= 320),
  action text not null check (action in ('ajout', 'modification', 'suppression')),
  entity text not null check (char_length(entity) <= 40),
  entity_id text check (entity_id is null or char_length(entity_id) <= 80),
  label text check (label is null or char_length(label) <= 200),
  changes jsonb
);

create index if not exists activity_log_created_idx on public.activity_log (created_at desc);
create index if not exists activity_log_actor_idx on public.activity_log (actor_email, created_at desc);

alter table public.activity_log enable row level security;

drop policy if exists "activity_log_select_owner" on public.activity_log;
create policy "activity_log_select_owner" on public.activity_log
  for select to authenticated
  using ((select public.is_owner()));

revoke all on table public.activity_log from public, anon, authenticated;
grant select on table public.activity_log to authenticated;
grant all on table public.activity_log to service_role;

-- --- Déclencheur générique -------------------------------------------------------------
-- tg_argv[0] : type d'objet affiché (« produit », « commande »…) ;
-- tg_argv[1] : colonne qui sert de libellé (name, code, number, key…).
-- Gros champs (photos, variantes, description, réglages) : noté « modifié », sans valeurs.

create or replace function public.log_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_changes jsonb;
  v_label text;
  v_big text[] := array['images', 'variants', 'specs', 'highlights', 'description', 'value', 'items', 'internal_notes'];
begin
  if coalesce(v_claims ->> 'role', '') <> 'authenticated' then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, case when k = any (v_big) then '["…", "…"]'::jsonb else jsonb_build_array(v_old -> k, v_new -> k) end)
      into v_changes
      from jsonb_object_keys(v_new) k
      where k not in ('updated_at', 'created_at', 'position') and (v_old -> k) is distinct from (v_new -> k);
    if v_changes is null then
      return null; -- rien de visible n'a changé (ex. ordre d'affichage)
    end if;
  end if;

  if tg_table_name = 'admins' then
    select u.email into v_label from auth.users u where u.id = (v_row ->> 'user_id')::uuid;
  else
    v_label := v_row ->> tg_argv[1];
  end if;

  insert into public.activity_log (actor_id, actor_email, action, entity, entity_id, label, changes)
  values (
    nullif(v_claims ->> 'sub', '')::uuid,
    v_claims ->> 'email',
    case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
    tg_argv[0],
    left(coalesce(v_row ->> 'id', v_row ->> 'key', v_row ->> 'user_id'), 80),
    left(v_label, 200),
    v_changes
  );
  return null;
end;
$$;

revoke all on function public.log_activity() from public, anon, authenticated;

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('products', 'produit', 'name'),
      ('categories', 'catégorie', 'name'),
      ('promotions', 'promotion', 'name'),
      ('promo_codes', 'code promo', 'code'),
      ('settings', 'réglage', 'key'),
      ('delivery_zones', 'zone de livraison', 'name'),
      ('reviews', 'avis', 'name'),
      ('orders', 'commande', 'number'),
      ('repair_requests', 'réparation', 'number'),
      ('admins', 'membre de l''équipe', 'user_id')
    ) as v(tbl, entity, label_col)
  loop
    if to_regclass('public.' || t.tbl) is not null then
      execute format('drop trigger if exists %I on public.%I', t.tbl || '_activity', t.tbl);
      execute format(
        'create trigger %I after insert or update or delete on public.%I for each row execute function public.log_activity(%L, %L)',
        t.tbl || '_activity', t.tbl, t.entity, t.label_col
      );
    end if;
  end loop;
end
$$;


-- #############################################################################
-- # migrations/20261126002200_promo_code_attempts.sql
-- #############################################################################
-- =============================================================================
-- 22 · Codes promo : limite d'essais (anti-devinette)
-- =============================================================================
-- Rejouable. Comme pour les demandes de réparation (3 par heure et par numéro),
-- la vérification d'un code est limitée : 10 essais ratés par heure et par
-- client. Seuls les échecs comptent (code inconnu, expiré, épuisé) : un client
-- qui retape un bon code n'est jamais bloqué.
--   client = empreinte SHA-256 de l'adresse IP, calculée par le serveur Next.js
--   (l'adresse elle-même n'est jamais enregistrée). Lignes de plus d'un jour
--   effacées au fil des vérifications.
-- Le serveur appelle aussi check_promo_code avant place_order : deviner un code
-- en passant commande est soumis à la même limite.

create table if not exists public.promo_code_attempts (
  id bigint generated always as identity primary key,
  client text not null check (char_length(client) between 8 and 128),
  created_at timestamptz not null default now()
);

create index if not exists promo_code_attempts_client_idx on public.promo_code_attempts (client, created_at desc);

alter table public.promo_code_attempts enable row level security;
revoke all on table public.promo_code_attempts from public, anon, authenticated;
grant all on table public.promo_code_attempts to service_role;

-- Ancienne signature (migration 17) remplacée par la version avec client
drop function if exists public.check_promo_code(text);

create or replace function public.check_promo_code(p_code text, p_client text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_client text := nullif(trim(coalesce(p_client, '')), '');
  v_pc public.promo_codes%rowtype;
  v_reason text;
begin
  if v_client is not null then
    delete from public.promo_code_attempts where created_at < now() - interval '1 day';
    if (select count(*) from public.promo_code_attempts
        where client = v_client and created_at > now() - interval '1 hour') >= 10 then
      return jsonb_build_object('ok', false, 'reason', 'too_many_attempts');
    end if;
  end if;

  select * into v_pc from public.promo_codes where code = v_code;
  if not found or not v_pc.is_active or (v_pc.starts_at is not null and v_pc.starts_at > now()) then
    v_reason := 'invalid';
  elsif v_pc.expires_at is not null and v_pc.expires_at <= now() then
    v_reason := 'expired';
  elsif v_pc.max_uses is not null
     and (select count(*) from public.orders o where o.promo_code = v_code and o.status <> 'annulee') >= v_pc.max_uses then
    v_reason := 'used_up';
  end if;

  if v_reason is not null then
    if v_client is not null then
      insert into public.promo_code_attempts (client) values (left(v_client, 128));
    end if;
    return jsonb_build_object('ok', false, 'reason', v_reason);
  end if;
  return jsonb_build_object('ok', true, 'code', v_pc.code, 'kind', v_pc.kind, 'value', v_pc.value, 'min_order', v_pc.min_order);
end;
$$;

revoke all on function public.check_promo_code(text, text) from public, anon, authenticated;
grant execute on function public.check_promo_code(text, text) to service_role;


-- #############################################################################
-- # migrations/20261126002300_customer_accounts.sql
-- #############################################################################
-- =============================================================================
-- 23 · Comptes clients
-- =============================================================================
-- Rejouable.
--   profiles          un profil par compte (id = auth.users.id), créé par un
--                     déclencheur à l'inscription (e-mail, lien magique ou Google) :
--                     nom, téléphone, adresse de livraison par défaut, date
--                     d'acceptation des CGV. Aucun rôle ni droit dans cette table :
--                     l'accès à l'admin reste décidé par public.admins seule.
--   orders.user_id    compte qui a passé la commande ;
--   repair_requests.user_id  compte rattaché à la demande (facultatif).
--   place_order       exige un client connecté (auth.uid()) dont l'e-mail est
--                     confirmé ; appelée avec la session du client (rôle
--                     authenticated), plus jamais avec la clé de service.
--   RLS               un client lit ses commandes (jamais celles des autres), son
--                     historique de statuts et ses réparations via des fonctions
--                     qui ne montrent ni les e-mails de l'équipe ni les notes
--                     internes ; il ne modifie rien d'autre que son profil.
--   rate_limit_hits   limites anti-robots (connexion, inscription, e-mails),
--                     client = empreinte SHA-256 de l'IP (jamais l'IP).

-- --- Profils ------------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 80),
  phone text check (phone is null or phone ~ '^[2-9][0-9]{7}$'),
  zone_id text references public.delivery_zones (id) on delete set null,
  city text not null default '' check (char_length(city) <= 80),
  address text not null default '' check (char_length(address) <= 300),
  cgv_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Ni insertion ni suppression par l'API (déclencheur et suppression du compte seulement) ;
-- modification limitée aux champs du client.
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, phone, zone_id, city, address, cgv_accepted_at) on table public.profiles to authenticated;
grant all on table public.profiles to service_role;

-- Création automatique du profil (inscription e-mail : nom et téléphone transmis
-- dans les métadonnées ; Google : nom du compte Google, téléphone demandé ensuite).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  -- « +223 66 11 22 33 », « 0022366112233 » ou « 66112233 » → 8 chiffres
  v_phone text := regexp_replace(regexp_replace(coalesce(v_meta ->> 'phone', ''), '\D', '', 'g'), '^(00)?223(?=[0-9]{8}$)', '');
begin
  insert into public.profiles (id, full_name, phone, cgv_accepted_at)
  values (
    new.id,
    left(trim(coalesce(v_meta ->> 'full_name', v_meta ->> 'name', '')), 80),
    case when v_phone ~ '^[2-9][0-9]{7}$' then v_phone end,
    case when (v_meta ->> 'cgv_accepted') = 'true' then now() end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Comptes déjà existants (équipe) : un profil vide, sans effet sur leurs droits
insert into public.profiles (id) select id from auth.users on conflict (id) do nothing;

-- --- Commandes et réparations rattachées au compte ---------------------------------------

alter table public.orders add column if not exists user_id uuid references auth.users (id) on delete set null;
create index if not exists orders_user_created_idx on public.orders (user_id, created_at desc);

drop policy if exists "orders_select_own" on public.orders;
create policy "orders_select_own" on public.orders
  for select to authenticated
  using (user_id = (select auth.uid()));
-- Aucune politique de modification pour les clients : statut et montants restent
-- réservés à l'équipe (orders_update_admin, is_staff).

alter table public.repair_requests add column if not exists user_id uuid references auth.users (id) on delete set null;
create index if not exists repair_requests_user_idx on public.repair_requests (user_id, created_at desc);

-- Historique des statuts d'une commande du client (sans l'e-mail de l'équipe)
create or replace function public.my_order_history(p_order uuid)
returns table (to_status public.order_status, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select h.to_status, h.created_at
  from public.order_status_history h
  join public.orders o on o.id = h.order_id
  where h.order_id = p_order and o.user_id = auth.uid() and auth.uid() is not null
  order by h.created_at, h.id;
$$;

-- Réparations du client (sans les notes internes de l'atelier)
create or replace function public.my_repairs()
returns table (id uuid, number text, device text, issue text, status public.repair_status, quote_amount numeric, created_at timestamptz, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.number, r.device, r.issue, r.status, r.quote_amount, r.created_at, r.updated_at
  from public.repair_requests r
  where r.user_id = auth.uid() and auth.uid() is not null
  order by r.created_at desc
  limit 100;
$$;

revoke all on function public.my_order_history(uuid), public.my_repairs() from public, anon, authenticated;
grant execute on function public.my_order_history(uuid), public.my_repairs() to authenticated;

-- Demande de réparation : rattachée au compte si le serveur transmet un user_id
-- (session vérifiée côté serveur ; fonction réservée à la clé de service).
create or replace function public.create_repair_request(p_request jsonb)
returns table (request_id uuid, request_number text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := trim(coalesce(p_request ->> 'name', ''));
  v_phone text := coalesce(p_request ->> 'phone', '');
  v_device text := trim(coalesce(p_request ->> 'device', ''));
  v_issue text := trim(coalesce(p_request ->> 'issue', ''));
  v_user uuid;
  v_row public.repair_requests%rowtype;
begin
  if char_length(v_name) not between 2 and 80 then raise exception 'invalid_name'; end if;
  if v_phone !~ '^[2-9][0-9]{7}$' then raise exception 'invalid_phone'; end if;
  if char_length(v_device) not between 2 and 80 then raise exception 'invalid_device'; end if;
  if char_length(v_issue) not between 3 and 1000 then raise exception 'invalid_issue'; end if;
  if coalesce(p_request ->> 'user_id', '') ~ '^[0-9a-f-]{36}$' then
    select id into v_user from auth.users where id = (p_request ->> 'user_id')::uuid;
  end if;

  if (select count(*) from public.repair_requests
      where phone = v_phone and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'too_many_requests';
  end if;

  insert into public.repair_requests (customer_name, phone, device, issue, user_id)
  values (v_name, v_phone, v_device, v_issue, v_user)
  returning * into v_row;

  return query select v_row.id, v_row.number;
end;
$$;

revoke all on function public.create_repair_request(jsonb) from public, anon, authenticated;
grant execute on function public.create_repair_request(jsonb) to service_role;

-- --- Journaux : ventes des clients et équipe bien distinguées -----------------------------
-- Historique du stock : une baisse faite par place_order est une vente (app.stock_reason),
-- quel que soit le rôle de la requête (désormais celui du client).

create or replace function public.log_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  v_email text := v_claims ->> 'email';
  v_forced text := nullif(current_setting('app.stock_reason', true), '');
  v_reason text;
  v_actor text;
  v_note text := nullif(trim(coalesce(current_setting('app.stock_note', true), '')), '');
begin
  if tg_op = 'INSERT' then
    if new.stock > 0 then
      insert into public.stock_movements (product_id, product_name, delta, stock_after, reason, note, actor)
      values (new.id, new.name, new.stock, new.stock, 'creation', null, coalesce(v_email, 'Système'));
    end if;
    return new;
  end if;

  if new.stock = old.stock then
    return new;
  end if;

  if pg_trigger_depth() > 1 then
    v_reason := case when new.stock > old.stock then 'annulation' else 'reprise' end;
    v_actor := coalesce(v_email, 'Système');
  elsif v_forced = 'vente' or coalesce(v_claims ->> 'role', '') = 'service_role' then
    v_reason := 'vente';
    v_actor := 'Commande en ligne';
  else
    v_reason := 'ajustement';
    v_actor := coalesce(v_email, 'Éditeur SQL Supabase');
  end if;

  insert into public.stock_movements (product_id, product_name, delta, stock_after, reason, note, actor)
  values (new.id, new.name, new.stock - old.stock, new.stock, v_reason, left(v_note, 200), left(v_actor, 200));
  return new;
end;
$$;

-- Journal d'activité : seulement les membres de l'équipe (jamais les clients)
create or replace function public.log_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_changes jsonb;
  v_label text;
  v_big text[] := array['images', 'variants', 'specs', 'highlights', 'description', 'value', 'items', 'internal_notes'];
begin
  if coalesce(v_claims ->> 'role', '') <> 'authenticated' or not public.is_staff() then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, case when k = any (v_big) then '["…", "…"]'::jsonb else jsonb_build_array(v_old -> k, v_new -> k) end)
      into v_changes
      from jsonb_object_keys(v_new) k
      where k not in ('updated_at', 'created_at', 'position') and (v_old -> k) is distinct from (v_new -> k);
    if v_changes is null then
      return null;
    end if;
  end if;

  if tg_table_name = 'admins' then
    select u.email into v_label from auth.users u where u.id = (v_row ->> 'user_id')::uuid;
  else
    v_label := v_row ->> tg_argv[1];
  end if;

  insert into public.activity_log (actor_id, actor_email, action, entity, entity_id, label, changes)
  values (
    nullif(v_claims ->> 'sub', '')::uuid,
    v_claims ->> 'email',
    case tg_op when 'INSERT' then 'ajout' when 'UPDATE' then 'modification' else 'suppression' end,
    tg_argv[0],
    left(coalesce(v_row ->> 'id', v_row ->> 'key', v_row ->> 'user_id'), 80),
    left(v_label, 200),
    v_changes
  );
  return null;
end;
$$;

-- --- Création de commande : client connecté et confirmé, commande rattachée ---------------
-- Identique à la migration 17, plus : auth.uid() obligatoire, e-mail confirmé,
-- orders.user_id, ventes marquées pour l'historique du stock. Exécutable par
-- authenticated seulement (ni anon, ni la clé de service).

create or replace function public.place_order(p_customer jsonb, p_items jsonb, p_delivery text, p_payment text)
returns table (order_id uuid, order_number text, order_total numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_zone public.delivery_zones%rowtype;
  v_qty integer;
  v_price numeric;
  v_color text;
  v_storage text;
  v_lines jsonb := '[]'::jsonb;
  v_subtotal numeric := 0;
  v_fee numeric := 0;
  v_region text;
  v_delivery jsonb;
  v_payment jsonb;
  v_free_from numeric;
  v_offered boolean := false; -- un produit « livraison offerte » dans la commande
  v_order public.orders%rowtype;
  v_base numeric;
  v_code text;
  v_pc public.promo_codes%rowtype;
  v_discount numeric := 0;
  v_user uuid := auth.uid();
begin
  -- Compte client obligatoire, e-mail confirmé (Google : déjà confirmé)
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users u where u.id = v_user and u.email_confirmed_at is not null) then
    raise exception 'email_not_confirmed';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 30 then
    raise exception 'invalid_items';
  end if;

  -- Mode de paiement : doit exister et être activé
  select value into v_payment from public.settings where key = 'payment';
  if not exists (
    select 1 from jsonb_array_elements(coalesce(v_payment -> 'methods', '[]'::jsonb)) m
    where m ->> 'id' = p_payment and coalesce((m ->> 'enabled')::boolean, false)
  ) then
    raise exception 'invalid_payment';
  end if;

  perform 1
    from public.products
    where id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e)
    order by id
    for update;

  -- Les baisses de stock de cette commande sont des ventes (historique du stock)
  perform set_config('app.stock_reason', 'vente', true);

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'qty')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'invalid_qty';
    end if;

    select * into v_product
      from public.products p
      where p.id = (v_item ->> 'product_id')::uuid and p.is_active
        and (p.category_id is null
             or exists (select 1 from public.categories c where c.id = p.category_id and c.is_active));
    if not found then
      raise exception 'product_unavailable';
    end if;

    v_color := nullif(v_item ->> 'color', '');
    v_storage := nullif(v_item ->> 'storage', '');

    -- Prix : capacité choisie, sinon prix promo s'il est en cours, sinon prix normal
    v_price := public.product_current_price(v_product);
    if jsonb_array_length(coalesce(v_product.variants -> 'storage', '[]'::jsonb)) > 0 then
      select (s ->> 'price')::numeric into v_price
        from jsonb_array_elements(v_product.variants -> 'storage') s
        where s ->> 'label' = v_storage;
      if v_price is null then
        raise exception 'invalid_variant';
      end if;
    end if;

    if jsonb_array_length(coalesce(v_product.variants -> 'colors', '[]'::jsonb)) > 0
       and not exists (
         select 1 from jsonb_array_elements(v_product.variants -> 'colors') c where c ->> 'name' = v_color
       ) then
      raise exception 'invalid_variant';
    end if;

    -- Promotion (produit, catégorie ou tout le site) : le meilleur prix l'emporte, sans cumul
    v_base := case when jsonb_array_length(coalesce(v_product.variants -> 'storage', '[]'::jsonb)) > 0
                   then v_price else v_product.price end;
    if v_base is not null and v_base > 0 then
      v_price := least(v_price, public.campaign_price(v_product, v_base));
    end if;

    -- Produit sans prix (« Prix à renseigner ») : jamais vendu
    if v_price is null or v_price <= 0 then
      raise exception 'product_unavailable';
    end if;

    if v_product.free_delivery then
      v_offered := true;
    end if;

    update public.products set stock = stock - v_qty where id = v_product.id and stock >= v_qty;
    if not found then
      raise exception 'insufficient_stock' using detail = v_product.name;
    end if;

    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id,
      'slug', v_product.slug,
      'name', v_product.name,
      'color', v_color,
      'storage', v_storage,
      'qty', v_qty,
      'price', round(v_price),
      'image', v_product.images[1]
    );
    v_subtotal := v_subtotal + round(v_price) * v_qty;
  end loop;
  perform set_config('app.stock_reason', '', true);

  -- Code promo (facultatif) : vérifié ici, jamais calculé par le navigateur.
  -- Utilisations = commandes non annulées portant ce code (annuler rend l'utilisation).
  v_code := upper(nullif(trim(coalesce(p_customer ->> 'promo_code', '')), ''));
  if v_code is not null then
    select * into v_pc from public.promo_codes where code = v_code for update;
    if not found or not v_pc.is_active or (v_pc.starts_at is not null and v_pc.starts_at > now()) then
      raise exception 'promo_code_invalid';
    end if;
    if v_pc.expires_at is not null and v_pc.expires_at <= now() then
      raise exception 'promo_code_expired';
    end if;
    if v_subtotal < v_pc.min_order then
      raise exception 'promo_code_min_order' using detail = v_pc.min_order::text;
    end if;
    if v_pc.max_uses is not null
       and (select count(*) from public.orders o where o.promo_code = v_code and o.status <> 'annulee') >= v_pc.max_uses then
      raise exception 'promo_code_used_up';
    end if;
    v_discount := case v_pc.kind
      when 'percent' then round(v_subtotal * v_pc.value / 100)
      else least(v_pc.value, v_subtotal)
    end;
  end if;

  -- Livraison (le seuil « offerte dès » porte sur le montant après remise)
  select value into v_delivery from public.settings where key = 'delivery';
  if p_delivery = 'pickup' then
    if coalesce((v_delivery -> 'pickup' ->> 'enabled')::boolean, true) is not true then
      raise exception 'invalid_delivery';
    end if;
    v_fee := 0;
    v_region := coalesce(v_delivery -> 'pickup' ->> 'label', 'Retrait en magasin');
  elsif p_delivery = 'home' then
    select * into v_zone from public.delivery_zones where id = p_customer ->> 'zone_id' and is_active;
    if not found then
      raise exception 'invalid_zone';
    end if;
    v_fee := v_zone.fee;
    v_region := v_zone.name;
    v_free_from := (v_delivery ->> 'free_from')::numeric;
    if v_offered or (v_free_from is not null and v_subtotal - v_discount >= v_free_from) then
      v_fee := 0;
    end if;
  else
    raise exception 'invalid_delivery';
  end if;

  insert into public.orders (
    customer_name, phone, region, city, address, delivery_method, payment_method,
    items, subtotal, delivery_fee, total, note, promo_code, discount, user_id
  ) values (
    trim(p_customer ->> 'name'),
    p_customer ->> 'phone',
    v_region,
    coalesce(trim(p_customer ->> 'city'), ''),
    case when p_delivery = 'pickup' then '' else coalesce(trim(p_customer ->> 'address'), '') end,
    p_delivery,
    p_payment,
    v_lines,
    v_subtotal,
    v_fee,
    v_subtotal - v_discount + v_fee,
    nullif(trim(p_customer ->> 'note'), ''),
    case when v_discount > 0 then v_code end,
    v_discount,
    v_user
  )
  returning * into v_order;

  return query select v_order.id, v_order.number, v_order.total;
end;
$$;

revoke all on function public.place_order(jsonb, jsonb, text, text) from public, anon, authenticated, service_role;
grant execute on function public.place_order(jsonb, jsonb, text, text) to authenticated;

-- --- Clients (admin) : comptes, hors équipe ----------------------------------------------

create or replace function public.admin_customer_accounts(p_q text default null, p_user uuid default null)
returns table (
  user_id uuid,
  email text,
  full_name text,
  phone text,
  provider text,
  email_confirmed boolean,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  orders_count bigint,
  total_spent numeric,
  last_order_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := nullif(trim(coalesce(p_q, '')), '');
  v_digits text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g');
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if length(v_digits) > 8 and v_digits like '223%' then
    v_digits := substr(v_digits, 4);
  end if;
  return query
    select u.id, u.email::text, p.full_name, p.phone,
           coalesce(u.raw_app_meta_data ->> 'provider', 'email'),
           u.email_confirmed_at is not null,
           u.created_at, u.last_sign_in_at,
           count(o.id) filter (where o.status <> 'annulee'),
           coalesce(sum(o.total) filter (where o.status <> 'annulee'), 0),
           max(o.created_at)
    from auth.users u
    join public.profiles p on p.id = u.id
    left join public.orders o on o.user_id = u.id
    where not exists (select 1 from public.admins a where a.user_id = u.id)
      and (p_user is null or u.id = p_user)
      and (v_q is null
           or u.email ilike '%' || v_q || '%'
           or p.full_name ilike '%' || v_q || '%'
           or (length(v_digits) >= 3 and p.phone like '%' || v_digits || '%'))
    group by u.id, p.id
    order by max(o.created_at) desc nulls last, u.created_at desc
    limit 300;
end;
$$;

revoke all on function public.admin_customer_accounts(text, uuid) from public, anon, authenticated;
grant execute on function public.admin_customer_accounts(text, uuid) to authenticated;

-- --- Limites anti-robots (connexion, inscription, e-mails) ---------------------------------
-- Appelées par le serveur Next.js (clé de service) avant chaque tentative.

create table if not exists public.rate_limit_hits (
  id bigint generated always as identity primary key,
  bucket text not null check (bucket in ('login', 'signup', 'email')),
  client text not null check (char_length(client) between 8 and 128),
  created_at timestamptz not null default now()
);

create index if not exists rate_limit_hits_idx on public.rate_limit_hits (bucket, client, created_at desc);

alter table public.rate_limit_hits enable row level security;
revoke all on table public.rate_limit_hits from public, anon, authenticated;
grant all on table public.rate_limit_hits to service_role;

-- true = encore permis (moins de p_max essais dans la dernière heure)
create or replace function public.rate_limit_allowed(p_bucket text, p_client text, p_max integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select count(*) from public.rate_limit_hits
          where bucket = p_bucket and client = p_client and created_at > now() - interval '1 hour') < p_max;
$$;

create or replace function public.rate_limit_hit(p_bucket text, p_client text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.rate_limit_hits where created_at < now() - interval '1 day';
  insert into public.rate_limit_hits (bucket, client) values (p_bucket, left(p_client, 128));
end;
$$;

revoke all on function public.rate_limit_allowed(text, text, integer), public.rate_limit_hit(text, text) from public, anon, authenticated;
grant execute on function public.rate_limit_allowed(text, text, integer), public.rate_limit_hit(text, text) to service_role;


-- #############################################################################
-- # migrations/20261126002400_product_reviews.sql
-- #############################################################################
-- =============================================================================
-- 24 · Avis produits des clients (note, recommandation, photos, modération)
-- =============================================================================
-- Rejouable. Distinct de public.reviews (témoignages saisis par l'admin, inchangés).
--   product_reviews   un avis par client et par produit ; « En attente » à la
--                     création et après chaque modification ; public seulement
--                     une fois publié par l'équipe (propriétaire ou gérant).
--   Achat vérifié     calculé par la base : une commande LIVRÉE du client contient
--                     le produit. L'avis reste possible sans achat (badge absent).
--   Sécurité          le client n'écrit que note, titre, texte, recommandation et
--                     photos (GRANT par colonne) ; statut, réponse et modération
--                     passent par admin_moderate_product_review (is_admin). Texte
--                     nettoyé (aucune balise HTML), 5 nouveaux avis par heure et par
--                     client, photos limitées au dossier du client (3 au plus).
--   Signalement       par les visiteurs (clé de service, empreinte de l'IP) ;
--                     3 signalements différents → l'avis repasse « En attente ».
-- Colonnes lisibles par le public : jamais user_id, motif de refus ni signalements.

create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  title text not null default '' check (char_length(title) <= 80),
  body text not null check (char_length(body) between 10 and 600),
  recommends boolean not null default true,
  photos text[] not null default '{}' check (cardinality(photos) <= 3),
  author_name text not null default '' check (char_length(author_name) <= 60),
  verified_purchase boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'published', 'rejected', 'hidden')),
  reject_reason text check (reject_reason is null or char_length(reject_reason) <= 300),
  reply text check (reply is null or char_length(reply) <= 600),
  replied_at timestamptz,
  moderated_by text,
  moderated_at timestamptz,
  report_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, user_id)
);

create index if not exists product_reviews_product_idx on public.product_reviews (product_id, status, created_at desc);
create index if not exists product_reviews_status_idx on public.product_reviews (status, created_at desc);
create index if not exists product_reviews_user_idx on public.product_reviews (user_id, created_at desc);

create or replace trigger product_reviews_updated_at
  before update on public.product_reviews
  for each row execute function public.set_updated_at();

-- --- Contrôles à l'écriture (client) ------------------------------------------------------

create or replace function public.product_review_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_photo text;
  v_prefix text;
begin
  -- Seule la modération (fonction admin) peut changer statut, réponse ou motif
  if coalesce(current_setting('app.review_moderation', true), '') <> 'on' then
    if tg_op = 'INSERT' then
      if new.user_id is distinct from auth.uid() or auth.uid() is null then
        raise exception 'forbidden' using errcode = '42501';
      end if;
      if (select count(*) from public.product_reviews r
          where r.user_id = new.user_id and r.created_at > now() - interval '1 hour') >= 5 then
        raise exception 'too_many_reviews';
      end if;
      new.status := 'pending';
      new.reject_reason := null;
      new.reply := null;
      new.replied_at := null;
      new.moderated_by := null;
      new.moderated_at := null;
      new.report_count := 0;
    else
      new.user_id := old.user_id;
      new.product_id := old.product_id;
      new.reply := old.reply;
      new.replied_at := old.replied_at;
      new.moderated_by := old.moderated_by;
      new.moderated_at := old.moderated_at;
      new.report_count := old.report_count;
      -- Contenu modifié par le client : nouvelle relecture
      if (new.rating, new.title, new.body, new.recommends, new.photos)
         is distinct from (old.rating, old.title, old.body, old.recommends, old.photos) then
        new.status := 'pending';
        new.reject_reason := null;
      else
        new.status := old.status;
        new.reject_reason := old.reject_reason;
      end if;
    end if;

    -- Texte nettoyé : aucune balise HTML, espaces superflus retirés
    new.title := left(btrim(regexp_replace(regexp_replace(coalesce(new.title, ''), '<[^>]*>', '', 'g'), '\s+', ' ', 'g')), 80);
    new.body := btrim(regexp_replace(regexp_replace(new.body, '<[^>]*>', '', 'g'), '[ \t]+', ' ', 'g'));
    if char_length(new.body) < 10 then
      raise exception 'review_too_short';
    end if;

    -- Photos : uniquement des fichiers envoyés par ce client dans son dossier
    v_prefix := '/storage/v1/object/public/catalog/reviews/' || new.user_id::text || '/';
    foreach v_photo in array coalesce(new.photos, '{}') loop
      if position(v_prefix in v_photo) = 0 or v_photo !~ '^https://' then
        raise exception 'invalid_photo';
      end if;
    end loop;
  end if;

  -- Nom affiché : prénom + initiale du nom (jamais l'e-mail)
  select p.full_name into v_name from public.profiles p where p.id = new.user_id;
  v_name := btrim(coalesce(v_name, ''));
  new.author_name := case
    when v_name = '' then 'Client'
    when position(' ' in v_name) > 0 then split_part(v_name, ' ', 1) || ' ' || left(split_part(v_name, ' ', 2), 1) || '.'
    else v_name
  end;
  new.author_name := left(new.author_name, 60);

  -- Achat vérifié : commande livrée de ce client contenant ce produit
  new.verified_purchase := exists (
    select 1 from public.orders o
    where o.user_id = new.user_id and o.status = 'livree'
      and o.items @> jsonb_build_array(jsonb_build_object('product_id', new.product_id::text))
  );
  return new;
end;
$$;

revoke all on function public.product_review_guard() from public, anon, authenticated;

drop trigger if exists product_reviews_guard on public.product_reviews;
create trigger product_reviews_guard
  before insert or update on public.product_reviews
  for each row execute function public.product_review_guard();

-- --- RLS et droits ---------------------------------------------------------------------------

alter table public.product_reviews enable row level security;

drop policy if exists "product_reviews_select" on public.product_reviews;
create policy "product_reviews_select" on public.product_reviews
  for select to anon, authenticated
  using (status = 'published' or user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "product_reviews_insert_own" on public.product_reviews;
create policy "product_reviews_insert_own" on public.product_reviews
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "product_reviews_update_own" on public.product_reviews;
create policy "product_reviews_update_own" on public.product_reviews
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "product_reviews_delete_own" on public.product_reviews;
create policy "product_reviews_delete_own" on public.product_reviews
  for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on table public.product_reviews from public, anon, authenticated;
grant select (id, product_id, rating, title, body, recommends, photos, author_name, verified_purchase, status, reply, replied_at, created_at, updated_at)
  on table public.product_reviews to anon, authenticated;
grant insert (product_id, rating, title, body, recommends, photos) on table public.product_reviews to authenticated;
grant update (rating, title, body, recommends, photos) on table public.product_reviews to authenticated;
grant delete on table public.product_reviews to authenticated;
grant all on table public.product_reviews to service_role;

-- --- Lectures publiques ----------------------------------------------------------------------

-- Note moyenne, nombre d'avis et % de recommandation par produit (avis publiés seulement)
create or replace function public.product_rating_stats()
returns table (product_id uuid, reviews integer, average numeric, recommend_pct integer)
language sql
stable
security definer
set search_path = ''
as $$
  select r.product_id, count(*)::integer, round(avg(r.rating), 1),
         round(100.0 * count(*) filter (where r.recommends) / count(*))::integer
  from public.product_reviews r
  where r.status = 'published'
  group by r.product_id;
$$;

revoke all on function public.product_rating_stats() from public;
grant execute on function public.product_rating_stats() to anon, authenticated, service_role;

-- --- Espace client -----------------------------------------------------------------------------

create or replace function public.my_product_reviews()
returns table (
  id uuid, product_id uuid, product_name text, product_slug text, rating smallint, title text, body text,
  recommends boolean, photos text[], verified_purchase boolean, status text, reject_reason text,
  reply text, created_at timestamptz, updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.product_id, p.name, p.slug, r.rating, r.title, r.body, r.recommends, r.photos,
         r.verified_purchase, r.status, r.reject_reason, r.reply, r.created_at, r.updated_at
  from public.product_reviews r
  join public.products p on p.id = r.product_id
  where r.user_id = auth.uid() and auth.uid() is not null
  order by r.updated_at desc;
$$;

-- Produits reçus (commandes livrées) que le client n'a pas encore notés
create or replace function public.my_reviewable_products()
returns table (product_id uuid, name text, slug text, image text, delivered_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.name, p.slug, p.images[1], max(o.updated_at)
  from public.orders o
  cross join lateral jsonb_array_elements(o.items) l
  join public.products p on p.id = (l ->> 'product_id')::uuid
  where o.user_id = auth.uid() and auth.uid() is not null and o.status = 'livree'
    and not exists (select 1 from public.product_reviews r where r.user_id = auth.uid() and r.product_id = p.id)
  group by p.id
  order by max(o.updated_at) desc
  limit 20;
$$;

revoke all on function public.my_product_reviews(), public.my_reviewable_products() from public, anon, authenticated;
grant execute on function public.my_product_reviews(), public.my_reviewable_products() to authenticated;

-- --- Modération (propriétaire et gérant) ----------------------------------------------------

create or replace function public.admin_product_reviews(p_status text default null)
returns table (
  id uuid, product_id uuid, product_name text, product_slug text, user_email text, author_name text,
  rating smallint, title text, body text, recommends boolean, photos text[], verified_purchase boolean,
  status text, reject_reason text, reply text, replied_at timestamptz, moderated_by text, moderated_at timestamptz,
  report_count integer, created_at timestamptz, updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select r.id, r.product_id, p.name, p.slug, u.email::text, r.author_name, r.rating, r.title, r.body,
           r.recommends, r.photos, r.verified_purchase, r.status, r.reject_reason, r.reply, r.replied_at,
           r.moderated_by, r.moderated_at, r.report_count, r.created_at, r.updated_at
    from public.product_reviews r
    join public.products p on p.id = r.product_id
    left join auth.users u on u.id = r.user_id
    where p_status is null or r.status = p_status
    order by (r.status = 'pending') desc, r.report_count desc, r.updated_at desc
    limit 300;
end;
$$;

-- p_action : publish | reject (motif obligatoire) | hide | reply (texte vide = retirer la réponse)
create or replace function public.admin_moderate_product_review(p_id uuid, p_action text, p_text text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email';
  v_text text := nullif(btrim(regexp_replace(coalesce(p_text, ''), '<[^>]*>', '', 'g')), '');
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform set_config('app.review_moderation', 'on', true);
  if p_action = 'publish' then
    update public.product_reviews set status = 'published', reject_reason = null, report_count = 0, moderated_by = v_by, moderated_at = now() where id = p_id;
  elsif p_action = 'reject' then
    if v_text is null then raise exception 'reason_required'; end if;
    update public.product_reviews set status = 'rejected', reject_reason = left(v_text, 300), moderated_by = v_by, moderated_at = now() where id = p_id;
  elsif p_action = 'hide' then
    update public.product_reviews set status = 'hidden', moderated_by = v_by, moderated_at = now() where id = p_id;
  elsif p_action = 'reply' then
    update public.product_reviews set reply = left(v_text, 600), replied_at = case when v_text is null then null else now() end where id = p_id;
  else
    raise exception 'invalid_action';
  end if;
  if not found then
    perform set_config('app.review_moderation', '', true);
    raise exception 'not_found';
  end if;
  perform set_config('app.review_moderation', '', true);
end;
$$;

create or replace function public.admin_pending_reviews_count()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return (select count(*) from public.product_reviews where status = 'pending');
end;
$$;

revoke all on function public.admin_product_reviews(text), public.admin_moderate_product_review(uuid, text, text), public.admin_pending_reviews_count()
  from public, anon, authenticated;
grant execute on function public.admin_product_reviews(text), public.admin_moderate_product_review(uuid, text, text), public.admin_pending_reviews_count()
  to authenticated;

-- --- Signalement d'un avis abusif (visiteurs, via le serveur) ---------------------------------

create table if not exists public.product_review_reports (
  review_id uuid not null references public.product_reviews (id) on delete cascade,
  client text not null check (char_length(client) between 8 and 128),
  created_at timestamptz not null default now(),
  primary key (review_id, client)
);

alter table public.product_review_reports enable row level security;
revoke all on table public.product_review_reports from public, anon, authenticated;
grant all on table public.product_review_reports to service_role;

-- true = signalement enregistré (une fois par visiteur et par avis)
create or replace function public.report_product_review(p_id uuid, p_client text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not exists (select 1 from public.product_reviews where id = p_id and status = 'published') then
    return false;
  end if;
  insert into public.product_review_reports (review_id, client) values (p_id, left(p_client, 128)) on conflict do nothing;
  if not found then
    return false;
  end if;
  perform set_config('app.review_moderation', 'on', true);
  update public.product_reviews set report_count = report_count + 1 where id = p_id returning report_count into v_count;
  if v_count >= 3 then
    update public.product_reviews set status = 'pending' where id = p_id;
  end if;
  perform set_config('app.review_moderation', '', true);
  return true;
end;
$$;

revoke all on function public.report_product_review(uuid, text) from public, anon, authenticated;
grant execute on function public.report_product_review(uuid, text) to service_role;

-- Limites anti-robots : nouveau compteur « signalement »
alter table public.rate_limit_hits drop constraint if exists rate_limit_hits_bucket_check;
alter table public.rate_limit_hits add constraint rate_limit_hits_bucket_check check (bucket in ('login', 'signup', 'email', 'report'));

-- --- Photos des avis : chaque client dans son dossier catalog/reviews/<id>/ -------------------

drop policy if exists "catalog_insert_review" on storage.objects;
create policy "catalog_insert_review" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'catalog' and name like 'reviews/' || (select auth.uid())::text || '/%');

drop policy if exists "catalog_delete_review" on storage.objects;
create policy "catalog_delete_review" on storage.objects
  for delete to authenticated
  using (bucket_id = 'catalog' and name like 'reviews/' || (select auth.uid())::text || '/%');

drop policy if exists "catalog_select_review" on storage.objects;
create policy "catalog_select_review" on storage.objects
  for select to authenticated
  using (bucket_id = 'catalog' and name like 'reviews/' || (select auth.uid())::text || '/%');

-- --- Journal d'activité : modération par l'équipe ---------------------------------------------
drop trigger if exists product_reviews_activity on public.product_reviews;
create trigger product_reviews_activity
  after insert or update or delete on public.product_reviews
  for each row execute function public.log_activity('avis produit', 'title');


-- #############################################################################
-- # migrations/20261126002500_customer_addresses.sql
-- #############################################################################
-- =============================================================================
-- 25 · Carnet d'adresses des clients, consignes et position de livraison
-- =============================================================================
-- Rejouable. place_order N'EST PAS modifiée.
--   customer_addresses   adresses enregistrées par le client (10 au plus) :
--                        libellé (Maison, Bureau…), destinataire, téléphone,
--                        zone de livraison existante, quartier / rue / repère,
--                        consignes pour le livreur, position facultative.
--                        Une seule adresse par défaut. RLS : les siennes seulement.
--   orders               nouvelles colonnes facultatives, copiées au moment de
--                        l'achat : delivery_instructions, delivery_lat, delivery_lng.
--                        Nom, téléphone, zone, quartier et adresse sont déjà copiés
--                        dans la commande par place_order : modifier ou supprimer
--                        une adresse du carnet ne change jamais une commande passée.
--   set_order_delivery_details  complète une commande du client, juste après
--                        sa création (15 minutes, une seule fois, sa commande seulement).

create table if not exists public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  label text not null default '' check (char_length(label) <= 40),
  recipient_name text not null check (char_length(recipient_name) between 2 and 80),
  phone text not null check (phone ~ '^[2-9][0-9]{7}$'),
  zone_id text not null references public.delivery_zones (id),
  city text not null default '' check (char_length(city) <= 80),
  address text not null check (char_length(address) between 3 and 300),
  instructions text not null default '' check (char_length(instructions) <= 300),
  lat numeric(9, 6) check (lat is null or lat between -90 and 90),
  lng numeric(9, 6) check (lng is null or lng between -180 and 180),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_addresses_position_check check ((lat is null) = (lng is null))
);

create index if not exists customer_addresses_user_idx on public.customer_addresses (user_id, created_at);
create unique index if not exists customer_addresses_one_default on public.customer_addresses (user_id) where is_default;

create or replace trigger customer_addresses_updated_at
  before update on public.customer_addresses
  for each row execute function public.set_updated_at();

-- Contrôles : 10 adresses au plus, texte nettoyé, une seule adresse par défaut
create or replace function public.customer_address_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.user_id is distinct from auth.uid() or auth.uid() is null then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    if (select count(*) from public.customer_addresses where user_id = new.user_id) >= 10 then
      raise exception 'too_many_addresses';
    end if;
    -- Première adresse : adresse par défaut
    if not exists (select 1 from public.customer_addresses where user_id = new.user_id) then
      new.is_default := true;
    end if;
  else
    new.user_id := old.user_id;
  end if;
  new.label := left(btrim(regexp_replace(new.label, '<[^>]*>', '', 'g')), 40);
  new.recipient_name := btrim(regexp_replace(new.recipient_name, '<[^>]*>', '', 'g'));
  new.city := btrim(regexp_replace(new.city, '<[^>]*>', '', 'g'));
  new.address := btrim(regexp_replace(new.address, '<[^>]*>', '', 'g'));
  new.instructions := btrim(regexp_replace(new.instructions, '<[^>]*>', '', 'g'));
  if new.is_default then
    update public.customer_addresses set is_default = false where user_id = new.user_id and id <> new.id and is_default;
  end if;
  return new;
end;
$$;

-- Adresse par défaut supprimée : la plus récente des autres prend le relais
create or replace function public.customer_address_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_default then
    update public.customer_addresses set is_default = true
      where id = (select id from public.customer_addresses where user_id = old.user_id order by created_at desc limit 1);
  end if;
  return null;
end;
$$;

revoke all on function public.customer_address_guard(), public.customer_address_after_delete() from public, anon, authenticated;

drop trigger if exists customer_addresses_guard on public.customer_addresses;
create trigger customer_addresses_guard
  before insert or update on public.customer_addresses
  for each row execute function public.customer_address_guard();

drop trigger if exists customer_addresses_after_delete on public.customer_addresses;
create trigger customer_addresses_after_delete
  after delete on public.customer_addresses
  for each row execute function public.customer_address_after_delete();

alter table public.customer_addresses enable row level security;

drop policy if exists "customer_addresses_own" on public.customer_addresses;
create policy "customer_addresses_own" on public.customer_addresses
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on table public.customer_addresses from public, anon, authenticated;
grant select, delete on table public.customer_addresses to authenticated;
grant insert (label, recipient_name, phone, zone_id, city, address, instructions, lat, lng, is_default) on table public.customer_addresses to authenticated;
grant update (label, recipient_name, phone, zone_id, city, address, instructions, lat, lng, is_default) on table public.customer_addresses to authenticated;
grant all on table public.customer_addresses to service_role;

-- --- Commandes : consignes et position copiées au moment de l'achat -------------------------

alter table public.orders add column if not exists delivery_instructions text check (delivery_instructions is null or char_length(delivery_instructions) <= 300);
alter table public.orders add column if not exists delivery_lat numeric(9, 6) check (delivery_lat is null or delivery_lat between -90 and 90);
alter table public.orders add column if not exists delivery_lng numeric(9, 6) check (delivery_lng is null or delivery_lng between -180 and 180);

create or replace function public.set_order_delivery_details(p_order uuid, p_instructions text, p_lat numeric default null, p_lng numeric default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_text text := nullif(left(btrim(regexp_replace(coalesce(p_instructions, ''), '<[^>]*>', '', 'g')), 300), '');
  v_ok boolean := p_lat is not null and p_lng is not null and p_lat between -90 and 90 and p_lng between -180 and 180;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  update public.orders
    set delivery_instructions = v_text,
        delivery_lat = case when v_ok then round(p_lat, 6) end,
        delivery_lng = case when v_ok then round(p_lng, 6) end
    where id = p_order
      and user_id = auth.uid()
      and created_at > now() - interval '15 minutes'
      and delivery_instructions is null and delivery_lat is null;
  return found;
end;
$$;

revoke all on function public.set_order_delivery_details(uuid, text, numeric, numeric) from public, anon, authenticated;
grant execute on function public.set_order_delivery_details(uuid, text, numeric, numeric) to authenticated;


-- #############################################################################
-- # migrations/20261128002600_security_hardening.sql
-- #############################################################################
-- =============================================================================
-- 26 · Renforcement de la sécurité (audit avant la mise en production)
-- =============================================================================
-- Rejouable. Ne change aucune donnée, n'ajoute que des limites.
--   1. Commandes : 5 au plus par heure et par compte. Chaque commande réserve
--      du stock : sans limite, un compte pourrait vider le stock affiché en
--      passant des commandes en rafale (y compris en appelant place_order
--      directement avec sa session, sans passer par le site).
--   2. Photos d'avis : 20 au plus par jour et par client. Le client envoie ses
--      photos directement au stockage (dossier catalog/reviews/<son id>/) :
--      la taille (5 Mo) et le type (images) étaient déjà limités, pas le nombre.

-- --- 1. Commandes en rafale ---------------------------------------------------------

create or replace function public.orders_rate_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is not null then
    -- Deux commandes simultanées du même compte passent l'une après l'autre
    perform pg_advisory_xact_lock(hashtext('orders_rate:' || new.user_id::text));
    if (select count(*) from public.orders o
        where o.user_id = new.user_id and o.created_at > now() - interval '1 hour') >= 5 then
      raise exception 'too_many_orders';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.orders_rate_guard() from public, anon, authenticated;

drop trigger if exists orders_rate_guard on public.orders;
create trigger orders_rate_guard
  before insert on public.orders
  for each row execute function public.orders_rate_guard();

create index if not exists orders_user_created_idx on public.orders (user_id, created_at desc);

-- --- 2. Photos d'avis ---------------------------------------------------------------

create or replace function public.review_photo_quota_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and (select count(*) from storage.objects o
          where o.bucket_id = 'catalog'
            and o.name like 'reviews/' || auth.uid()::text || '/%'
            and o.created_at > now() - interval '1 day') < 20;
$$;

revoke all on function public.review_photo_quota_ok() from public, anon;
grant execute on function public.review_photo_quota_ok() to authenticated;

drop policy if exists "catalog_insert_review" on storage.objects;
create policy "catalog_insert_review" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'catalog'
    and name like 'reviews/' || (select auth.uid())::text || '/%'
    and (select public.review_photo_quota_ok())
  );


-- #############################################################################
-- # migrations/20261128002700_admin_customer_accounts.sql
-- #############################################################################
-- =============================================================================
-- 27 · Comptes clients dans l'admin (propriétaire et gérant)
-- =============================================================================
-- Rejouable.
--   profiles.suspended_at / suspended_reason / suspended_by
--                  compte suspendu : connexion refusée (auth.users.banned_until),
--                  sessions fermées, et plus aucune commande, adresse ni avis
--                  (déclencheurs ci-dessous) même avec un jeton encore valide.
--   admin_customer_accounts_list     liste filtrée, triée, paginée (+ total)
--   admin_customer_account_detail    fiche : infos, adresses, commandes, avis,
--                                    réparations (journalisé : « consultation »)
--   admin_customer_accounts_export   export CSV (journalisé, code récent exigé)
--   admin_set_customer_suspended     suspendre / réactiver (journalisé)
--   owner_delete_customer            suppression définitive, propriétaire seul,
--                                    code récent exigé (journalisée)
--   admin_new_accounts_stats         nouveaux comptes aujourd'hui / semaine / mois
-- Toutes : security definer, search_path vide, refus si is_admin() est faux.
-- is_admin() exige, depuis la migration 28, une session à double authentification
-- (aal2) de moins de 12 heures. Aucune donnée de compte n'est lisible par la clé
-- publique (anon) : ni table, ni fonction.

-- --- Suspension --------------------------------------------------------------------------

alter table public.profiles add column if not exists suspended_at timestamptz;
alter table public.profiles add column if not exists suspended_reason text;
alter table public.profiles add column if not exists suspended_by text;
alter table public.profiles drop constraint if exists profiles_suspended_reason_check;
alter table public.profiles add constraint profiles_suspended_reason_check check (suspended_reason is null or char_length(suspended_reason) <= 200);
-- Colonnes jamais modifiables par le client (GRANT colonne de la migration 23 inchangé)

-- Compte actif ? (client sans profil : actif ; utilisé par les déclencheurs ci-dessous)
create or replace function public.account_active(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.profiles where id = p_user and suspended_at is not null);
$$;

revoke all on function public.account_active(uuid) from public, anon, authenticated;

create or replace function public.suspended_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := coalesce(auth.uid(), new.user_id);
begin
  if v_user is not null and not public.account_active(v_user) then
    raise exception 'account_suspended' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.suspended_guard() from public, anon, authenticated;

drop trigger if exists orders_suspended_guard on public.orders;
create trigger orders_suspended_guard before insert on public.orders
  for each row execute function public.suspended_guard();
drop trigger if exists customer_addresses_suspended_guard on public.customer_addresses;
create trigger customer_addresses_suspended_guard before insert or update on public.customer_addresses
  for each row execute function public.suspended_guard();
drop trigger if exists product_reviews_suspended_guard on public.product_reviews;
create trigger product_reviews_suspended_guard before insert or update on public.product_reviews
  for each row when (auth.uid() = new.user_id) execute function public.suspended_guard();

-- --- Journal : nouvelles actions ---------------------------------------------------------

alter table public.activity_log drop constraint if exists activity_log_action_check;
alter table public.activity_log add constraint activity_log_action_check
  check (action in ('ajout', 'modification', 'suppression', 'consultation', 'export', 'suspension', 'réactivation', 'sécurité', 'connexion'));

-- Écriture d'une ligne au nom du membre connecté (jamais appelable par l'API)
create or replace function public.log_staff_event(p_action text, p_entity text, p_entity_id text, p_label text, p_changes jsonb default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
begin
  insert into public.activity_log (actor_id, actor_email, action, entity, entity_id, label, changes)
  values (auth.uid(), coalesce(v_claims ->> 'email', (select email from auth.users where id = auth.uid())),
          p_action, left(p_entity, 40), left(p_entity_id, 80), left(p_label, 200), p_changes);
end;
$$;

revoke all on function public.log_staff_event(text, text, text, text, jsonb) from public, anon, authenticated;

-- Code à 6 chiffres saisi il y a moins de p_seconds (actions très sensibles).
-- Version d'attente : la migration 28 (double authentification) la remplace.
-- Créée seulement si elle n'existe pas : rejouer ce fichier seul sur une base
-- déjà à jour ne doit jamais remettre cette version qui accepte tout.
do $do$
begin
  if to_regprocedure('public.staff_recent_mfa(integer)') is null then
    create function public.staff_recent_mfa(p_seconds integer default 300)
    returns boolean
    language plpgsql
    stable
    security definer
    set search_path = ''
    as $fn$
    begin
      return true;
    end;
    $fn$;
  end if;
end;
$do$;

revoke all on function public.staff_recent_mfa(integer) from public, anon;
grant execute on function public.staff_recent_mfa(integer) to authenticated;

-- --- Liste et export -----------------------------------------------------------------
-- p_provider : 'email' | 'google' | null ; p_confirmed / p_suspended / p_has_orders : booléen ou null
-- p_sort : 'recent' (inscription), 'connexion', 'depenses', 'commandes', 'nom'
-- Requête commune (interne : exécutable par personne, appelée par les deux fonctions publiques)

create or replace function public.customer_accounts_query(
  p_q text default null,
  p_provider text default null,
  p_confirmed boolean default null,
  p_suspended boolean default null,
  p_has_orders boolean default null,
  p_sort text default 'recent',
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  email text,
  full_name text,
  phone text,
  provider text,
  email_confirmed boolean,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  orders_count bigint,
  total_spent numeric,
  suspended boolean,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := nullif(left(trim(coalesce(p_q, '')), 80), '');
  v_digits text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g');
begin
  if length(v_digits) > 8 and v_digits like '223%' then
    v_digits := substr(v_digits, 4);
  end if;
  return query
    with base as (
      select u.id, u.email::text as email, p.full_name, p.phone,
             coalesce(u.raw_app_meta_data ->> 'provider', 'email') as provider,
             u.email_confirmed_at is not null as confirmed,
             u.created_at, u.last_sign_in_at,
             count(o.id) filter (where o.status <> 'annulee') as orders_count,
             coalesce(sum(o.total) filter (where o.status <> 'annulee'), 0) as total_spent,
             p.suspended_at is not null as suspended
      from auth.users u
      join public.profiles p on p.id = u.id
      left join public.orders o on o.user_id = u.id
      where not exists (select 1 from public.admins a where a.user_id = u.id)
        and (v_q is null
             or u.email ilike '%' || v_q || '%'
             or p.full_name ilike '%' || v_q || '%'
             or (length(v_digits) >= 3 and p.phone like '%' || v_digits || '%'))
      group by u.id, p.id
    )
    select b.id, b.email, b.full_name, b.phone, b.provider, b.confirmed, b.created_at, b.last_sign_in_at,
           b.orders_count, b.total_spent, b.suspended, count(*) over ()
    from base b
    where (p_provider is null or (p_provider = 'google') = (b.provider = 'google'))
      and (p_confirmed is null or b.confirmed = p_confirmed)
      and (p_suspended is null or b.suspended = p_suspended)
      and (p_has_orders is null or (b.orders_count > 0) = p_has_orders)
    order by
      case when p_sort = 'connexion' then b.last_sign_in_at end desc nulls last,
      case when p_sort = 'depenses' then b.total_spent end desc,
      case when p_sort = 'commandes' then b.orders_count end desc,
      case when p_sort = 'nom' then lower(nullif(b.full_name, '')) end asc nulls last,
      b.created_at desc, b.id
    limit greatest(1, least(coalesce(p_limit, 25), 10000))
    offset greatest(0, coalesce(p_offset, 0));
end;
$$;

revoke all on function public.customer_accounts_query(text, text, boolean, boolean, boolean, text, integer, integer) from public, anon, authenticated;

-- Liste paginée : 100 lignes au plus par page
create or replace function public.admin_customer_accounts_list(
  p_q text default null,
  p_provider text default null,
  p_confirmed boolean default null,
  p_suspended boolean default null,
  p_has_orders boolean default null,
  p_sort text default 'recent',
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  email text,
  full_name text,
  phone text,
  provider text,
  email_confirmed boolean,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  orders_count bigint,
  total_spent numeric,
  suspended boolean,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'permission denied: forbidden' using errcode = '42501';
  end if;
  return query select * from public.customer_accounts_query(p_q, p_provider, p_confirmed, p_suspended, p_has_orders, p_sort, least(coalesce(p_limit, 25), 100), p_offset);
end;
$$;

revoke all on function public.admin_customer_accounts_list(text, text, boolean, boolean, boolean, text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_customer_accounts_list(text, text, boolean, boolean, boolean, text, integer, integer) to authenticated;

-- Export : mêmes filtres, 10 000 comptes au plus, code récent exigé, journalisé
create or replace function public.admin_customer_accounts_export(
  p_q text default null,
  p_provider text default null,
  p_confirmed boolean default null,
  p_suspended boolean default null,
  p_has_orders boolean default null,
  p_sort text default 'recent'
)
returns table (
  user_id uuid,
  email text,
  full_name text,
  phone text,
  provider text,
  email_confirmed boolean,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  orders_count bigint,
  total_spent numeric,
  suspended boolean,
  total_count bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count bigint;
begin
  if not public.is_admin() then
    raise exception 'permission denied: forbidden' using errcode = '42501';
  end if;
  if not public.staff_recent_mfa(300) then
    raise exception 'step_up_required' using errcode = '42501';
  end if;
  select count(*) into v_count from public.customer_accounts_query(p_q, p_provider, p_confirmed, p_suspended, p_has_orders, p_sort, 10000, 0);
  perform public.log_staff_event('export', 'comptes clients', null, v_count || ' compte' || case when v_count > 1 then 's' else '' end,
    jsonb_strip_nulls(jsonb_build_object('recherche', p_q, 'inscription', p_provider, 'confirmé', p_confirmed, 'suspendu', p_suspended, 'avec commande', p_has_orders)));
  return query select * from public.customer_accounts_query(p_q, p_provider, p_confirmed, p_suspended, p_has_orders, p_sort, 10000, 0);
end;
$$;

revoke all on function public.admin_customer_accounts_export(text, text, boolean, boolean, boolean, text) from public, anon, authenticated;
grant execute on function public.admin_customer_accounts_export(text, text, boolean, boolean, boolean, text) to authenticated;

-- --- Fiche d'un compte (journalisée) ----------------------------------------------------

create or replace function public.admin_customer_account_detail(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account jsonb;
  v_phone text;
  v_label text;
begin
  if not public.is_admin() then
    raise exception 'permission denied: forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.admins where user_id = p_user) then
    raise exception 'not_found'; -- l'équipe ne se consulte pas ici
  end if;

  select jsonb_build_object(
           'user_id', u.id, 'email', u.email, 'full_name', p.full_name, 'phone', p.phone,
           'provider', coalesce(u.raw_app_meta_data ->> 'provider', 'email'),
           'email_confirmed', u.email_confirmed_at is not null,
           'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at,
           'zone_id', p.zone_id, 'city', p.city, 'address', p.address,
           'cgv_accepted_at', p.cgv_accepted_at,
           'suspended_at', p.suspended_at, 'suspended_reason', p.suspended_reason, 'suspended_by', p.suspended_by),
         p.phone, coalesce(nullif(p.full_name, ''), u.email)
    into v_account, v_phone, v_label
  from auth.users u
  join public.profiles p on p.id = u.id
  where u.id = p_user;
  if v_account is null then
    raise exception 'not_found';
  end if;

  perform public.log_staff_event('consultation', 'compte client', p_user::text, v_label);

  return jsonb_build_object(
    'account', v_account,
    'addresses', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'label', a.label, 'recipient_name', a.recipient_name, 'phone', a.phone,
                                          'zone', z.name, 'city', a.city, 'address', a.address, 'instructions', a.instructions,
                                          'lat', a.lat, 'lng', a.lng, 'is_default', a.is_default)
                       order by a.is_default desc, a.created_at)
      from public.customer_addresses a left join public.delivery_zones z on z.id = a.zone_id
      where a.user_id = p_user), '[]'::jsonb),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'total', o.total, 'created_at', o.created_at)
                       order by o.created_at desc)
      from (select * from public.orders where user_id = p_user order by created_at desc limit 50) o), '[]'::jsonb),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'product', pr.name, 'product_slug', pr.slug, 'rating', r.rating, 'title', r.title,
                                          'status', r.status, 'created_at', r.created_at)
                       order by r.created_at desc)
      from public.product_reviews r join public.products pr on pr.id = r.product_id
      where r.user_id = p_user), '[]'::jsonb),
    -- Réparations du compte, et celles demandées avec le même numéro avant l'inscription
    'repairs', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'number', x.number, 'device', x.device, 'status', x.status,
                                          'quote_amount', x.quote_amount, 'created_at', x.created_at)
                       order by x.created_at desc)
      from (select * from public.repair_requests
            where user_id = p_user or (v_phone is not null and phone = v_phone)
            order by created_at desc limit 50) x), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_customer_account_detail(uuid) from public, anon, authenticated;
grant execute on function public.admin_customer_account_detail(uuid) to authenticated;

-- --- Suspendre / réactiver -----------------------------------------------------------------

create or replace function public.admin_set_customer_suspended(p_user uuid, p_suspend boolean, p_reason text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label text;
  v_reason text := nullif(left(trim(regexp_replace(coalesce(p_reason, ''), '<[^>]*>', '', 'g')), 200), '');
  v_actor text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', '');
begin
  if not public.is_admin() then
    raise exception 'permission denied: forbidden' using errcode = '42501';
  end if;
  if p_user = auth.uid() or exists (select 1 from public.admins where user_id = p_user) then
    raise exception 'not_a_customer';
  end if;
  select coalesce(nullif(p.full_name, ''), u.email) into v_label
  from auth.users u join public.profiles p on p.id = u.id where u.id = p_user;
  if v_label is null then
    raise exception 'not_found';
  end if;

  if p_suspend then
    update public.profiles set suspended_at = coalesce(suspended_at, now()), suspended_reason = v_reason, suspended_by = left(v_actor, 200)
      where id = p_user;
    -- Connexion refusée par Supabase Auth, et toutes ses sessions fermées
    update auth.users set banned_until = 'infinity' where id = p_user;
    delete from auth.sessions where user_id = p_user;
  else
    update public.profiles set suspended_at = null, suspended_reason = null, suspended_by = null where id = p_user;
    update auth.users set banned_until = null where id = p_user;
  end if;

  perform public.log_staff_event(case when p_suspend then 'suspension' else 'réactivation' end, 'compte client', p_user::text, v_label,
    case when p_suspend and v_reason is not null then jsonb_build_object('motif', v_reason) end);
  return p_suspend;
end;
$$;

revoke all on function public.admin_set_customer_suspended(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.admin_set_customer_suspended(uuid, boolean, text) to authenticated;

-- --- Suppression définitive (propriétaire) ----------------------------------------------
-- Mêmes règles que la suppression par le client : refusée si une commande ou une
-- réparation est en cours. Profil, adresses et avis effacés ; commandes et
-- réparations gardées pour la comptabilité, détachées du compte.

create or replace function public.owner_delete_customer(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label text;
  v_email text;
begin
  if not public.is_owner() then
    raise exception 'permission denied: forbidden' using errcode = '42501';
  end if;
  if not public.staff_recent_mfa(300) then
    raise exception 'step_up_required' using errcode = '42501';
  end if;
  if p_user = auth.uid() or exists (select 1 from public.admins where user_id = p_user) then
    raise exception 'not_a_customer';
  end if;
  select coalesce(nullif(p.full_name, ''), u.email), u.email into v_label, v_email
  from auth.users u join public.profiles p on p.id = u.id where u.id = p_user;
  if v_label is null then
    raise exception 'not_found';
  end if;
  if exists (select 1 from public.orders where user_id = p_user and status in ('nouvelle', 'confirmee', 'expediee')) then
    raise exception 'order_in_progress';
  end if;
  if exists (select 1 from public.repair_requests where user_id = p_user and status in ('nouvelle', 'devis_envoye', 'en_cours', 'prete')) then
    raise exception 'repair_in_progress';
  end if;

  -- E-mail masqué dans le journal : la personne a demandé l'effacement de ses données
  perform public.log_staff_event('suppression', 'compte client', p_user::text,
    left(v_label, 1) || '*** (' || left(v_email, 1) || '***@' || split_part(v_email, '@', 2) || ')');
  delete from auth.users where id = p_user;
  return true;
end;
$$;

revoke all on function public.owner_delete_customer(uuid) from public, anon, authenticated;
grant execute on function public.owner_delete_customer(uuid) to authenticated;

-- --- Tableau de bord : nouveaux comptes (heure de Bamako = UTC) ---------------------------

create or replace function public.admin_new_accounts_stats()
returns table (today bigint, week bigint, month bigint, total bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Africa/Bamako')::date;
begin
  if not public.is_admin() then
    raise exception 'permission denied: forbidden' using errcode = '42501';
  end if;
  return query
    select count(*) filter (where (u.created_at at time zone 'Africa/Bamako')::date = v_today),
           count(*) filter (where (u.created_at at time zone 'Africa/Bamako')::date >= date_trunc('week', v_today)::date),
           count(*) filter (where (u.created_at at time zone 'Africa/Bamako')::date >= date_trunc('month', v_today)::date),
           count(*)
    from auth.users u
    join public.profiles p on p.id = u.id
    where not exists (select 1 from public.admins a where a.user_id = u.id);
end;
$$;

revoke all on function public.admin_new_accounts_stats() from public, anon, authenticated;
grant execute on function public.admin_new_accounts_stats() to authenticated;


-- #############################################################################
-- # migrations/20261128002800_staff_mfa.sql
-- #############################################################################
-- =============================================================================
-- 28 · Double authentification (code à 6 chiffres) obligatoire pour l'équipe
-- =============================================================================
-- Rejouable.
-- Supabase Auth gère les codes (MFA TOTP : application Google Authenticator,
-- Microsoft Authenticator, 2FAS…). Après le mot de passe, la session est de niveau
-- « aal1 » ; après le code, « aal2 » (champ aal du jeton, signé par Supabase).
--
--   staff_session_ok()  vrai seulement avec un jeton aal2, dont la session existe
--                       encore (déconnexion de tous les appareils = refus immédiat)
--                       et sans blocage en cours après 5 mauvais codes.
--   is_staff(), is_admin(), is_owner(), staff_role()
--                       exigent staff_session_ok() : TOUTES les règles RLS, les
--                       fonctions de l'admin et le stockage des photos refusent
--                       donc un membre qui n'a fait que le mot de passe, même en
--                       appelant l'API directement.
--   staff_gate()        état de SA session (membre ?, aal, appareils, début de
--                       session, blocage) : utilisé par le proxy pour choisir
--                       l'écran (code, activation) ; ne révèle rien d'autre.
--   staff_auth_*        tentatives et blocages (code : 5 essais puis 15 minutes ;
--                       mot de passe admin : 5 par e-mail, 20 par adresse IP),
--                       appelées par le serveur avec la clé de service.
--   owner_reset_member_mfa / service_reset_staff_mfa
--                       réinitialisation (propriétaire depuis Équipe, ou script du
--                       serveur) : appareils effacés, sessions fermées, journalisé.
-- L'inscription des clients reste ouverte : l'admin dépend de la table admins ET
-- de la double authentification, jamais du simple fait d'avoir un compte.

-- --- Tentatives et blocages ----------------------------------------------------------------

create table if not exists public.staff_auth_attempts (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('code', 'password_email', 'password_ip')),
  client text not null check (char_length(client) between 8 and 128),
  created_at timestamptz not null default now()
);

create index if not exists staff_auth_attempts_idx on public.staff_auth_attempts (kind, client, created_at desc);

create table if not exists public.staff_auth_locks (
  kind text not null check (kind in ('code', 'password_email', 'password_ip')),
  client text not null check (char_length(client) between 8 and 128),
  locked_until timestamptz not null,
  primary key (kind, client)
);

alter table public.staff_auth_attempts enable row level security;
alter table public.staff_auth_locks enable row level security;
revoke all on table public.staff_auth_attempts, public.staff_auth_locks from public, anon, authenticated;
grant all on table public.staff_auth_attempts, public.staff_auth_locks to service_role;

-- Fin du blocage en cours, ou null
create or replace function public.staff_auth_locked_until(p_kind text, p_client text)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select locked_until from public.staff_auth_locks where kind = p_kind and client = p_client and locked_until > now();
$$;

-- Échec : p_max échecs en p_minutes → blocage de p_minutes. Renvoie la fin du blocage, ou null.
create or replace function public.staff_auth_failed(p_kind text, p_client text, p_max integer, p_minutes integer)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_until timestamptz;
begin
  delete from public.staff_auth_attempts where created_at < now() - interval '1 day';
  delete from public.staff_auth_locks where locked_until < now() - interval '1 day';
  insert into public.staff_auth_attempts (kind, client) values (p_kind, left(p_client, 128));
  if (select count(*) from public.staff_auth_attempts
      where kind = p_kind and client = p_client and created_at > now() - make_interval(mins => p_minutes)) >= p_max then
    v_until := now() + make_interval(mins => p_minutes);
    insert into public.staff_auth_locks (kind, client, locked_until) values (p_kind, left(p_client, 128), v_until)
      on conflict (kind, client) do update set locked_until = excluded.locked_until;
    delete from public.staff_auth_attempts where kind = p_kind and client = p_client;
  end if;
  return v_until;
end;
$$;

-- Réussite : compteur remis à zéro
create or replace function public.staff_auth_succeeded(p_kind text, p_client text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.staff_auth_attempts where kind = p_kind and client = p_client;
  delete from public.staff_auth_locks where kind = p_kind and client = p_client;
end;
$$;

revoke all on function public.staff_auth_locked_until(text, text), public.staff_auth_failed(text, text, integer, integer), public.staff_auth_succeeded(text, text)
  from public, anon, authenticated;
grant execute on function public.staff_auth_locked_until(text, text), public.staff_auth_failed(text, text, integer, integer), public.staff_auth_succeeded(text, text)
  to service_role;

-- --- Session de l'équipe : double authentification exigée partout ---------------------------

-- Session ouverte (heure de connexion) : celle du jeton, si elle existe encore
create or replace function public.staff_session_started_at()
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sid uuid;
begin
  begin
    v_sid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  exception when others then
    return null;
  end;
  return (select s.created_at from auth.sessions s where s.id = v_sid and s.user_id = auth.uid());
end;
$$;

-- Durée maximale d'une session de l'équipe : fixée par la migration 29 (12 heures).
-- Ici, version d'attente créée seulement si elle n'existe pas : rejouer ce fichier
-- seul sur une base à jour ne doit jamais retirer la limite de 12 heures.
do $do$
begin
  if to_regprocedure('public.staff_session_fresh(timestamptz)') is null then
    create function public.staff_session_fresh(p_started timestamptz)
    returns boolean
    language sql
    stable
    set search_path = ''
    as $fn$
      select p_started is not null;
    $fn$;
  end if;
end;
$do$;

create or replace function public.staff_session_ok()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    return false;
  end if;
  if not public.staff_session_fresh(public.staff_session_started_at()) then
    return false; -- session fermée (déconnexion) ou trop ancienne
  end if;
  -- 5 mauvais codes : plus rien pendant 15 minutes, même avec une session déjà ouverte
  return public.staff_auth_locked_until('code', auth.uid()::text) is null;
end;
$$;

revoke all on function public.staff_session_started_at(), public.staff_session_fresh(timestamptz), public.staff_session_ok() from public, anon, authenticated;
grant execute on function public.staff_session_ok() to authenticated;

create or replace function public.staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.admins where user_id = auth.uid() and public.staff_session_ok();
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.staff_session_ok() and exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.staff_session_ok() and exists (select 1 from public.admins where user_id = auth.uid() and role in ('owner', 'manager'));
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.staff_session_ok() and exists (select 1 from public.admins where user_id = auth.uid() and role = 'owner');
$$;

revoke all on function public.staff_role(), public.is_staff(), public.is_admin(), public.is_owner() from public;
grant execute on function public.staff_role(), public.is_staff(), public.is_admin(), public.is_owner() to anon, authenticated;

-- Code à 6 chiffres saisi il y a moins de p_seconds (actions très sensibles : suppression
-- d'un compte, export, rôles, réinitialisation). Heure du dernier code : champ amr du
-- jeton, mis à jour par Supabase à chaque nouveau code (remplace la version d'attente de la migration 27).
create or replace function public.staff_recent_mfa(p_seconds integer default 300)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) e
    where e ->> 'method' = 'totp'
      and (e ->> 'timestamp')::bigint >= extract(epoch from now())::bigint - least(greatest(p_seconds, 30), 900));
$$;

revoke all on function public.staff_recent_mfa(integer) from public, anon;
grant execute on function public.staff_recent_mfa(integer) to authenticated;

-- État de SA session (proxy, écrans de connexion). Aucun droit : seulement des faits sur soi.
-- Créée seulement si elle n'existe pas : la migration 29 la remplace (heure de fin).
do $do$
begin
  if to_regprocedure('public.staff_gate()') is null then
    create function public.staff_gate()
    returns jsonb
    language plpgsql
    stable
    security definer
    set search_path = ''
    as $fn$
    declare
      v_role text;
      v_started timestamptz;
    begin
      select role into v_role from public.admins where user_id = auth.uid();
      if v_role is null then
        return jsonb_build_object('member', false);
      end if;
      v_started := public.staff_session_started_at();
      return jsonb_build_object(
        'member', true,
        'role', v_role,
        'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
        'factors', (select count(*) from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified'),
        'session_started_at', v_started,
        'session_valid', public.staff_session_fresh(v_started),
        'locked_until', public.staff_auth_locked_until('code', auth.uid()::text),
        'ok', public.staff_session_ok()
      );
    end;
    $fn$;
  end if;
end;
$do$;

revoke all on function public.staff_gate() from public, anon, authenticated;
grant execute on function public.staff_gate() to authenticated;

-- Ouverture de session réussie (après le code) : au journal du propriétaire
create or replace function public.staff_log_login()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform public.log_staff_event('connexion', 'session', null, null);
end;
$$;

revoke all on function public.staff_log_login() from public, anon, authenticated;
grant execute on function public.staff_log_login() to authenticated;

-- --- Équipe : appareils de chacun, réinitialisation -----------------------------------------

create or replace function public.owner_team_mfa()
returns table (user_id uuid, factors bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select a.user_id, (select count(*) from auth.mfa_factors f where f.user_id = a.user_id and f.status::text = 'verified')
    from public.admins a;
end;
$$;

revoke all on function public.owner_team_mfa() from public, anon, authenticated;
grant execute on function public.owner_team_mfa() to authenticated;

-- Efface les appareils et ferme les sessions d'un membre (interne)
create or replace function public.staff_mfa_wipe(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from auth.mfa_factors where user_id = p_user;
  delete from auth.sessions where user_id = p_user;
  delete from public.staff_auth_locks where kind = 'code' and client = p_user::text;
  delete from public.staff_auth_attempts where kind = 'code' and client = p_user::text;
end;
$$;

revoke all on function public.staff_mfa_wipe(uuid) from public, anon, authenticated;

-- Propriétaire → gérant ou vendeur (téléphone perdu) : code récent exigé, journalisé
create or replace function public.owner_reset_member_mfa(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not public.staff_recent_mfa(300) then
    raise exception 'step_up_required' using errcode = '42501';
  end if;
  select u.email into v_email from public.admins a join auth.users u on u.id = a.user_id
    where a.user_id = p_user and a.role in ('manager', 'seller') and a.user_id <> auth.uid();
  if v_email is null then
    raise exception 'not_found';
  end if;
  perform public.staff_mfa_wipe(p_user);
  perform public.log_staff_event('sécurité', 'membre de l''équipe', p_user::text, 'a réinitialisé la double authentification de ' || v_email);
end;
$$;

revoke all on function public.owner_reset_member_mfa(uuid) from public, anon, authenticated;
grant execute on function public.owner_reset_member_mfa(uuid) to authenticated;

-- Script du serveur (clé de service, lancé par une personne : scripts/reinitialiser-double-auth.mjs)
create or replace function public.service_reset_staff_mfa(p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_email text;
begin
  select u.id, u.email into v_user, v_email from public.admins a join auth.users u on u.id = a.user_id
    where lower(u.email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'not_found';
  end if;
  perform public.staff_mfa_wipe(v_user);
  insert into public.activity_log (actor_id, actor_email, action, entity, entity_id, label)
  values (null, 'serveur', 'sécurité', 'membre de l''équipe', v_user::text,
          'a réinitialisé la double authentification de ' || v_email || ' (script du serveur)');
  return v_user;
end;
$$;

revoke all on function public.service_reset_staff_mfa(text) from public, anon, authenticated;
grant execute on function public.service_reset_staff_mfa(text) to service_role;

-- Ses propres réglages de sécurité, au journal (liste fermée d'événements)
create or replace function public.staff_log_security(p_event text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label text := case p_event
    when 'device_added' then 'a ajouté un appareil de double authentification'
    when 'device_removed' then 'a retiré un appareil de double authentification'
    when 'signout_all' then 'a déconnecté tous ses appareils'
  end;
begin
  if v_label is null then
    raise exception 'invalid_event';
  end if;
  if not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform public.log_staff_event('sécurité', 'session', null, v_label);
end;
$$;

revoke all on function public.staff_log_security(text) from public, anon, authenticated;
grant execute on function public.staff_log_security(text) to authenticated;


-- #############################################################################
-- # migrations/20261128002900_staff_session_12h.sql
-- #############################################################################
-- =============================================================================
-- 29 · Session de l'équipe : 12 heures au plus, sans prolongation
-- =============================================================================
-- Rejouable. Ne dépend d'aucune option payante de Supabase (« time-boxed
-- sessions ») : la base compare l'heure d'ouverture de la session (auth.sessions,
-- au mot de passe) à l'heure actuelle, à CHAQUE requête de l'équipe, via
-- staff_session_ok() → is_staff / is_admin / is_owner. Au-delà de 12 heures, plus
-- aucune donnée de l'admin n'est lisible ni modifiable, même si Supabase
-- rafraîchit le jeton : il faut se reconnecter (mot de passe + code). Les
-- comptes clients ne sont pas concernés (leur session est inchangée).
-- Actions très sensibles, nouveau code exigé aussi pour : ajout d'un membre et
-- changement de rôle (owner_add_member, owner_set_role).

create or replace function public.staff_session_hours()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 12;
$$;

revoke all on function public.staff_session_hours() from public;
grant execute on function public.staff_session_hours() to anon, authenticated, service_role;

create or replace function public.staff_session_fresh(p_started timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_started is not null and p_started > now() - make_interval(hours => public.staff_session_hours());
$$;

revoke all on function public.staff_session_fresh(timestamptz) from public, anon, authenticated;

-- État de SA session, avec l'heure de fin (rappel 15 minutes avant, page Mon compte)
create or replace function public.staff_gate()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_started timestamptz;
begin
  select role into v_role from public.admins where user_id = auth.uid();
  if v_role is null then
    return jsonb_build_object('member', false);
  end if;
  v_started := public.staff_session_started_at();
  return jsonb_build_object(
    'member', true,
    'role', v_role,
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'factors', (select count(*) from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified'),
    'session_started_at', v_started,
    'session_expires_at', v_started + make_interval(hours => public.staff_session_hours()),
    'session_valid', public.staff_session_fresh(v_started),
    'locked_until', public.staff_auth_locked_until('code', auth.uid()::text),
    'ok', public.staff_session_ok()
  );
end;
$$;

revoke all on function public.staff_gate() from public, anon, authenticated;
grant execute on function public.staff_gate() to authenticated;

-- --- Équipe : nouveau code pour donner un accès ou changer un rôle --------------------------

create or replace function public.owner_add_member(p_email text, p_role text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not public.staff_recent_mfa(300) then
    raise exception 'step_up_required' using errcode = '42501';
  end if;
  if p_role not in ('manager', 'seller') then
    raise exception 'invalid_role';
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'user_not_found';
  end if;
  if exists (select 1 from public.admins where user_id = v_user and role = 'owner') then
    raise exception 'is_owner';
  end if;
  insert into public.admins (user_id, role) values (v_user, p_role)
  on conflict (user_id) do update set role = excluded.role;
  return v_user;
end;
$$;

create or replace function public.owner_set_role(p_user uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not public.staff_recent_mfa(300) then
    raise exception 'step_up_required' using errcode = '42501';
  end if;
  if p_role not in ('manager', 'seller') then
    raise exception 'invalid_role';
  end if;
  update public.admins set role = p_role where user_id = p_user and role <> 'owner';
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;

revoke all on function public.owner_add_member(text, text), public.owner_set_role(uuid, text) from public, anon, authenticated;
grant execute on function public.owner_add_member(text, text), public.owner_set_role(uuid, text) to authenticated;


-- #############################################################################
-- # migrations/20261128003000_order_idempotency.sql
-- #############################################################################
-- =============================================================================
-- 30 · Anti-doublon de commande (clé d'idempotence)
-- =============================================================================
-- Rejouable. Un double clic, ou un nouvel essai après une connexion lente
-- (réponse perdue alors que la commande était enregistrée), ne doit créer
-- qu'UNE commande et ne réserver le stock qu'une fois.
--
--   Le site tire une clé (uuid) par tentative de commande et la renvoie à
--   chaque nouvel essai. place_order_once(clé, …) :
--     1. verrouille la paire (compte, clé) : deux envois simultanés passent
--        l'un après l'autre ;
--     2. si une commande de CE compte porte déjà cette clé : la renvoie,
--        sans rien créer ni toucher au stock (replayed = true) ;
--     3. sinon appelle place_order (inchangée : prix, stock, limites) et la
--        clé est posée sur la commande dès son insertion.
--   Index unique (compte, clé) : garde-fou en dernier recours.
-- place_order reste appelable comme avant (une version précédente du site,
-- après un retour arrière, continue de fonctionner).

alter table public.orders add column if not exists idempotency_key uuid;

create unique index if not exists orders_idempotency_idx
  on public.orders (user_id, idempotency_key)
  where idempotency_key is not null;

-- Clé posée à l'insertion, lue dans un réglage de la transaction (posé par place_order_once
-- seulement : un client ne peut pas appeler set_config par l'API).
create or replace function public.orders_set_idempotency_key()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_key text := nullif(current_setting('app.order_key', true), '');
begin
  new.idempotency_key := case when v_key ~ '^[0-9a-f-]{36}$' then v_key::uuid end;
  return new;
end;
$$;

revoke all on function public.orders_set_idempotency_key() from public, anon, authenticated;

drop trigger if exists orders_idempotency_key on public.orders;
create trigger orders_idempotency_key
  before insert on public.orders
  for each row execute function public.orders_set_idempotency_key();

create or replace function public.place_order_once(p_key uuid, p_customer jsonb, p_items jsonb, p_delivery text, p_payment text)
returns table (order_id uuid, order_number text, order_total numeric, replayed boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_number text;
  v_total numeric;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_key is null then
    raise exception 'invalid_idempotency_key';
  end if;

  -- Même compte, même clé : un seul passage à la fois (jusqu'à la fin de la transaction)
  perform pg_advisory_xact_lock(hashtext('order_once:' || v_uid::text || ':' || p_key::text));

  select o.id, o.number, o.total into v_id, v_number, v_total
  from public.orders o
  where o.user_id = v_uid and o.idempotency_key = p_key;
  if found then
    return query select v_id, v_number, v_total, true;
    return;
  end if;

  perform set_config('app.order_key', p_key::text, true);
  select r.order_id, r.order_number, r.order_total into v_id, v_number, v_total
  from public.place_order(p_customer, p_items, p_delivery, p_payment) r;
  perform set_config('app.order_key', '', true);

  return query select v_id, v_number, v_total, false;
end;
$$;

revoke all on function public.place_order_once(uuid, jsonb, jsonb, text, text) from public, anon, authenticated, service_role;
grant execute on function public.place_order_once(uuid, jsonb, jsonb, text, text) to authenticated;


-- #############################################################################
-- # migrations/20261128003100_maintenance.sql
-- #############################################################################
-- =============================================================================
-- 31 · Mode maintenance (boutique fermée temporairement)
-- =============================================================================
-- Rejouable. Réglage « maintenance » (Admin → Paramètres → Maintenance) :
--   { "enabled": true|false, "message": "Retour lundi à 8 h" }
-- Écrit par le propriétaire ou le gérant (règles existantes de settings : is_admin),
-- inscrit au journal d'activité comme les autres réglages.
-- Activé : AUCUNE commande ne peut être créée, par aucun chemin (site, appel
-- direct de place_order ou de place_order_once avec une session client) : le
-- déclencheur refuse l'insertion (store_closed) et tout est annulé, stock compris.
-- Le site reste consultable, l'admin reste accessible, les demandes de réparation
-- restent ouvertes (devis sur WhatsApp).

insert into public.settings (key, value)
values ('maintenance', '{ "enabled": false, "message": "" }'::jsonb)
on conflict (key) do nothing;

-- Boutique ouverte ? (réglage absent ou illisible : ouverte, comme avant la migration)
create or replace function public.store_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not coalesce((select s.value -> 'enabled' = 'true'::jsonb from public.settings s where s.key = 'maintenance'), false);
$$;

revoke all on function public.store_open() from public;
grant execute on function public.store_open() to anon, authenticated, service_role;

create or replace function public.orders_maintenance_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.store_open() then
    raise exception 'store_closed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.orders_maintenance_guard() from public, anon, authenticated;

drop trigger if exists orders_maintenance_guard on public.orders;
create trigger orders_maintenance_guard
  before insert on public.orders
  for each row execute function public.orders_maintenance_guard();


-- #############################################################################
-- # migrations/20261128003200_staff_login_journal.sql
-- #############################################################################
-- =============================================================================
-- 32 · Journal des connexions à l'administration (propriétaire seul)
-- =============================================================================
-- Rejouable. Chaque essai de connexion à /admin, réussi ou non :
--   étape     password (e-mail + mot de passe) ou code (code à 6 chiffres)
--   résultat  success (code bon : session ouverte), password_ok (mot de passe bon,
--             code attendu), bad_password, bad_code, locked (bloqué après trop
--             d'essais), not_staff (compte hors de l'équipe), robot (vérification
--             anti-robot refusée)
--   heure, e-mail saisi, appareil (navigateur et système, lus par le serveur),
--   réseau (adresse IP tronquée : 196.200.12.x ; jamais l'adresse complète).
-- Écrit UNIQUEMENT par le serveur (clé de service, staff_login_record) ; lisible
-- UNIQUEMENT par le propriétaire (avec double authentification), jamais modifiable.
-- Garde-fous : 60 lignes par heure au plus depuis un même réseau (une attaque ne
-- remplit pas la table), conservation 90 jours.

create table if not exists public.staff_login_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  email text not null check (char_length(email) <= 200),
  user_id uuid references auth.users (id) on delete set null,
  step text not null check (step in ('password', 'code')),
  outcome text not null check (outcome in ('success', 'password_ok', 'bad_password', 'bad_code', 'locked', 'not_staff', 'robot')),
  device text not null default '' check (char_length(device) <= 80),
  ip_hint text not null default '' check (char_length(ip_hint) <= 45),
  -- Empreinte du réseau (SHA-256 de l'IP), pour la limite de 60 lignes par heure ; jamais affichée
  client text not null default '' check (char_length(client) <= 128)
);

create index if not exists staff_login_events_created_idx on public.staff_login_events (created_at desc);
create index if not exists staff_login_events_client_idx on public.staff_login_events (client, created_at desc);

alter table public.staff_login_events enable row level security;
revoke all on table public.staff_login_events from public, anon, authenticated;
grant all on table public.staff_login_events to service_role;
-- Propriétaire : lecture seule, sans l'empreinte réseau
grant select (id, created_at, email, user_id, step, outcome, device, ip_hint) on table public.staff_login_events to authenticated;

drop policy if exists "staff_login_events_select_owner" on public.staff_login_events;
create policy "staff_login_events_select_owner" on public.staff_login_events
  for select to authenticated
  using ((select public.is_owner()));

-- Écriture (serveur seulement). Renvoie false si la ligne n'est pas gardée (limite atteinte).
create or replace function public.staff_login_record(
  p_email text,
  p_user uuid,
  p_step text,
  p_outcome text,
  p_device text default '',
  p_ip_hint text default '',
  p_client text default ''
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client text := left(coalesce(p_client, ''), 128);
begin
  delete from public.staff_login_events where created_at < now() - interval '90 days';
  if v_client <> '' and (select count(*) from public.staff_login_events
                         where client = v_client and created_at > now() - interval '1 hour') >= 60 then
    return false;
  end if;
  insert into public.staff_login_events (email, user_id, step, outcome, device, ip_hint, client)
  values (left(lower(trim(coalesce(p_email, ''))), 200),
          case when exists (select 1 from auth.users where id = p_user) then p_user end,
          p_step, p_outcome,
          left(regexp_replace(coalesce(p_device, ''), '[<>]', '', 'g'), 80),
          left(regexp_replace(coalesce(p_ip_hint, ''), '[^0-9a-fA-F:.x]', '', 'g'), 45),
          v_client);
  return true;
end;
$$;

revoke all on function public.staff_login_record(text, uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.staff_login_record(text, uuid, text, text, text, text, text) to service_role;


-- #############################################################################
-- # migrations/20261130003300_price_from.sql
-- #############################################################################
-- =============================================================================
-- 33 · Prix « à partir de » : commande sur WhatsApp seulement
-- =============================================================================
-- Rejouable. Aucune colonne nouvelle : deux clés facultatives de products.variants
-- (déjà libre, écrites par l'admin comme les couleurs et capacités) :
--   "price_from": true       prix le plus bas, affiché « dès … » ; le prix exact
--                            dépend du modèle (verre trempé de 500 à 1 000 FCFA…)
--   "option_label": "…"      titre du choix d'option sur la fiche (« Modèle
--                            compatible » pour une coque) ; absent = « Capacité »
-- Un produit « à partir de » ne se commande pas en ligne : le montant d'une
-- commande ne se corrige pas après coup (l'admin ne modifie que le statut). Le
-- site le retire du panier ; ce déclencheur le refuse aussi en base, par tout
-- chemin (place_order, place_order_once, appel direct), et tout est annulé.

create or replace function public.orders_price_from_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from jsonb_array_elements(coalesce(new.items, '[]'::jsonb)) i
    join public.products p on p.id::text = i ->> 'product_id'
    where p.variants -> 'price_from' = 'true'::jsonb
  ) then
    raise exception 'price_on_request' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.orders_price_from_guard() from public, anon, authenticated;

drop trigger if exists orders_price_from_guard on public.orders;
create trigger orders_price_from_guard
  before insert on public.orders
  for each row execute function public.orders_price_from_guard();


-- #############################################################################
-- # migrations/20261130003400_fiche_boutique.sql
-- #############################################################################
-- =============================================================================
-- 34 · Infos de la boutique d'après la fiche du client (30 novembre 2026)
-- =============================================================================
-- Rejouable. Chaque valeur n'est remplacée que si elle est encore celle posée
-- par les migrations précédentes (ou vide) : une saisie du commerçant dans
-- Admin → Paramètres n'est jamais écrasée.
--   • mentions légales (CGV) : entreprise individuelle, RCCM, NIF
--   • adresse : « Marché de N'Tabacoro » (quartier et ville inchangés)
--   • horaires : « Toujours ouvert » (TODO client : à confirmer)
--   • paiement à la livraison : pas dans les régions (texte affiché au client)
-- NON modifiés, en attente du client : numéro WhatsApp et téléphones, frais
-- de livraison par zone, seuil de livraison offerte, Orange Money (numéro à venir).

update public.settings
  set value = value
    || case
         when coalesce(value -> 'legal' ->> 'form', '') = ''
          and coalesce(value -> 'legal' ->> 'rccm', '') = ''
          and coalesce(value -> 'legal' ->> 'nif', '') = ''
         then '{ "legal": { "form": "Entreprise individuelle", "rccm": "MA.kti.2025.A421", "nif": "025054653L" } }'::jsonb
         else '{}'::jsonb
       end
    || case
         when coalesce(value -> 'address' ->> 'street', '') in ('', 'Près de l''école fondamentale')
         then jsonb_build_object('address', coalesce(value -> 'address', '{}'::jsonb) || '{ "street": "Marché de N''Tabacoro" }'::jsonb)
         else '{}'::jsonb
       end
    || case
         when value -> 'hours' is null or value -> 'hours' = '[{ "days": "Tous les jours", "time": "8h – 21h" }]'::jsonb
         then '{ "hours": [{ "days": "Tous les jours", "time": "Toujours ouvert" }] }'::jsonb
         else '{}'::jsonb
       end
  where key = 'store';

-- Paiement à la livraison : texte d'origine complété (Bamako seulement)
update public.settings s
  set value = jsonb_set(
    s.value,
    '{methods}',
    (
      select jsonb_agg(
        case
          when m ->> 'id' = 'cod' and m ->> 'instructions' = 'Vous payez en espèces au livreur, après avoir vérifié le colis.'
          then m || '{ "instructions": "Vous payez en espèces au livreur, après avoir vérifié le colis. À Bamako seulement : pour une livraison en région, nous convenons du paiement avec vous sur WhatsApp." }'::jsonb
          else m
        end
        order by i
      )
      from jsonb_array_elements(s.value -> 'methods') with ordinality as e(m, i)
    )
  )
  where s.key = 'payment' and jsonb_typeof(s.value -> 'methods') = 'array' and jsonb_array_length(s.value -> 'methods') > 0;


-- #############################################################################
-- # migrations/20261130003500_ban_date_finie.sql
-- #############################################################################
-- =============================================================================
-- 35 · Suspension d'un compte client : date de fin lisible par Supabase Auth
-- =============================================================================
-- Rejouable. La migration 27 posait auth.users.banned_until = 'infinity' :
-- Supabase Auth ne sait pas lire cette valeur. La connexion était bien refusée,
-- mais avec une erreur inconnue, et le client voyait « Une erreur est survenue »
-- au lieu de « Ce compte est suspendu » (code user_banned).
-- Désormais : 100 ans à partir de la suspension, comme le fait Supabase pour un
-- ban de 876 000 heures (valeur prouvée lisible). Les comptes déjà suspendus
-- avec 'infinity' passent à cette date : ils restent refusés.
-- Inchangés : droits (is_admin, GRANT à authenticated seul), refus des comptes de
-- l'équipe, profil (suspended_at…), sessions fermées, journal, déclencheurs
-- *_suspended_guard.

create or replace function public.customer_ban_until()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select now() + interval '100 years';
$$;

revoke all on function public.customer_ban_until() from public, anon, authenticated;

create or replace function public.admin_set_customer_suspended(p_user uuid, p_suspend boolean, p_reason text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label text;
  v_reason text := nullif(left(trim(regexp_replace(coalesce(p_reason, ''), '<[^>]*>', '', 'g')), 200), '');
  v_actor text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', '');
begin
  if not public.is_admin() then
    raise exception 'permission denied: forbidden' using errcode = '42501';
  end if;
  if p_user = auth.uid() or exists (select 1 from public.admins where user_id = p_user) then
    raise exception 'not_a_customer';
  end if;
  select coalesce(nullif(p.full_name, ''), u.email) into v_label
  from auth.users u join public.profiles p on p.id = u.id where u.id = p_user;
  if v_label is null then
    raise exception 'not_found';
  end if;

  if p_suspend then
    update public.profiles set suspended_at = coalesce(suspended_at, now()), suspended_reason = v_reason, suspended_by = left(v_actor, 200)
      where id = p_user;
    -- Connexion refusée par Supabase Auth (user_banned), et toutes ses sessions fermées
    update auth.users set banned_until = public.customer_ban_until() where id = p_user;
    delete from auth.sessions where user_id = p_user;
  else
    update public.profiles set suspended_at = null, suspended_reason = null, suspended_by = null where id = p_user;
    update auth.users set banned_until = null where id = p_user;
  end if;

  perform public.log_staff_event(case when p_suspend then 'suspension' else 'réactivation' end, 'compte client', p_user::text, v_label,
    case when p_suspend and v_reason is not null then jsonb_build_object('motif', v_reason) end);
  return p_suspend;
end;
$$;

revoke all on function public.admin_set_customer_suspended(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.admin_set_customer_suspended(uuid, boolean, text) to authenticated;

-- Comptes déjà suspendus avec l'ancienne valeur : toujours refusés, avec la bonne erreur
update auth.users set banned_until = public.customer_ban_until() where banned_until = 'infinity';


-- #############################################################################
-- # migrations/20261130003600_fiche_suivi.sql
-- #############################################################################
-- =============================================================================
-- 36 · Réponses de suivi du client (30 novembre 2026)
-- =============================================================================
-- Rejouable. Comme les migrations 9, 10 et 34 : une valeur n'est remplacée que
-- si elle est encore celle d'exemple (ou celle posée par la migration 34) ; une
-- saisie du commerçant dans Admin → Paramètres n'est jamais écrasée.
--   • livraison jamais gratuite, prix selon le quartier confirmé sur WhatsApp :
--     frais d'exemple des zones à 0 (aucun montant affiché ni facturé), plus de
--     seuil de livraison offerte, plus de « livraison offerte » sur le casque Super Bass
--   • régions : pas de paiement à la livraison (Orange Money après dépôt du colis),
--     refusé en base par le déclencheur orders_cod_region_guard
--   • horaires : dimanche 9 h – 20 h ; ni Facebook ni Instagram ; TikTok ;
--     itinéraire Apple Plans et position exacte du magasin
--   • plus aucun numéro Mobile Money d'exemple (les modes restent désactivés
--     tant que le vrai numéro n'est pas saisi : refus de l'admin, migration 26)
-- Inchangés : numéro WhatsApp et téléphones (déjà 63 51 55 82), droits, place_order.

-- Frais d'exemple (config/site.ts d'origine) → 0
update public.delivery_zones z
  set fee = 0
  from (values
    ('bamako-commune-1', 1500), ('bamako-commune-2', 1500), ('bamako-commune-3', 1500), ('bamako-commune-4', 1500),
    ('bamako-commune-5', 2000), ('bamako-commune-6', 2000), ('kayes', 5000), ('koulikoro', 3000), ('sikasso', 4000),
    ('segou', 4000), ('mopti', 5000), ('tombouctou', 7500), ('gao', 7500), ('kidal', 10000), ('menaka', 10000),
    ('taoudenit', 10000)
  ) as d(id, fee)
  where z.id = d.id and z.fee = d.fee;

update public.settings
  set value = jsonb_set(value, '{free_from}', 'null'::jsonb)
  where key = 'delivery' and value -> 'free_from' = '100000'::jsonb;

update public.products set free_delivery = false where slug = 'casque-bluetooth-super-bass' and free_delivery;

-- Boutique : horaires, réseaux, itinéraire
update public.settings
  set value = value
    || case
         when value -> 'hours' = '[{ "days": "Tous les jours", "time": "Toujours ouvert" }]'::jsonb
         then '{ "hours": [{ "days": "Lundi – Samedi", "time": "Toujours ouvert" }, { "days": "Dimanche", "time": "9 h – 20 h" }] }'::jsonb
         else '{}'::jsonb
       end
    || jsonb_build_object('social',
         coalesce(value -> 'social', '{}'::jsonb)
         || case when coalesce(value -> 'social' ->> 'facebook', '') = 'https://www.facebook.com/share/14yBZGGk9Mi/?mibextid=wwXIfr'
                 then '{ "facebook": "" }'::jsonb else '{}'::jsonb end
         || case when coalesce(value -> 'social' ->> 'tiktok', '') = ''
                 then '{ "tiktok": "https://www.tiktok.com/@mobile__empire" }'::jsonb else '{}'::jsonb end)
    -- Lien vide ou recherche du quartier posée par la migration 20 → lien Apple Plans du client
    || case when coalesce(value ->> 'map_url', '') in ('', 'https://maps.google.com/?q=N%27Tabacoro%2C+Bamako%2C+Mali')
            then '{ "map_url": "https://maps.apple/p/DQN2v3ADe0Yw55" }'::jsonb else '{}'::jsonb end
    || case when coalesce(value ->> 'map_position', '') = '' then '{ "map_position": "12.558590, -7.854281" }'::jsonb else '{}'::jsonb end
  where key = 'store';

-- Paiement : textes posés par les migrations 8 et 34 → réponses du client ; numéros d'exemple retirés
update public.settings s
  set value = jsonb_set(
    s.value,
    '{methods}',
    (
      select jsonb_agg(
        case
          when m ->> 'id' = 'cod' and m ->> 'instructions' = 'Vous payez en espèces au livreur, après avoir vérifié le colis. À Bamako seulement : pour une livraison en région, nous convenons du paiement avec vous sur WhatsApp.'
            then m || '{ "instructions": "Vous payez en espèces au livreur, après avoir vérifié le colis. À Bamako seulement : en région, paiement par Orange Money après le dépôt du colis, avec la photo du bordereau d''expédition." }'::jsonb
          when m ->> 'id' = 'orange_money' and m ->> 'instructions' = 'Nous vous envoyons le numéro et le montant exact par WhatsApp après confirmation.'
            then m || jsonb_build_object(
              'instructions', 'Régions hors Bamako : paiement par Orange Money après le dépôt du colis ; nous vous envoyons la photo du bordereau d''expédition et le numéro par WhatsApp.',
              'account', case when m ->> 'account' in ('+223 70 00 00 00', '+223 60 00 00 00') then '' else m ->> 'account' end)
          when m ->> 'account' in ('+223 70 00 00 00', '+223 60 00 00 00') and not coalesce((m ->> 'enabled')::boolean, false)
            then m || '{ "account": "" }'::jsonb
          else m
        end
        order by i
      )
      from jsonb_array_elements(s.value -> 'methods') with ordinality as e(m, i)
    )
  )
  where s.key = 'payment' and jsonb_typeof(s.value -> 'methods') = 'array' and jsonb_array_length(s.value -> 'methods') > 0;

-- Paiement à la livraison refusé pour une zone « région », par tout chemin
create or replace function public.orders_cod_region_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.payment_method = 'cod' and new.delivery_method = 'home'
     and exists (select 1 from public.delivery_zones z where z.name = new.region and z.zone_group = 'region') then
    raise exception 'cod_not_in_region' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.orders_cod_region_guard() from public, anon, authenticated;

drop trigger if exists orders_cod_region_guard on public.orders;
create trigger orders_cod_region_guard
  before insert on public.orders
  for each row execute function public.orders_cod_region_guard();


-- #############################################################################
-- # migrations/20261130003700_price_on_request.sql
-- #############################################################################
-- =============================================================================
-- 37 · Prix sur demande : commande sur WhatsApp seulement
-- =============================================================================
-- Rejouable. Nouvelle clé facultative de products.variants :
--   "price_on_request": true   ni prix ni stock affichés (le client ne les a pas
--                              donnés) ; le produit reste visible, commandé sur WhatsApp
-- Même refus que le prix « à partir de » (migration 33, code price_on_request) : le
-- déclencheur orders_price_from_guard refuse aussi ces produits, par tout chemin.
-- Utile quand un ancien prix est resté en base (montre IO22, loupe d'écran) :
-- place_order l'accepterait sinon, alors que le site ne l'affiche pas.

create or replace function public.orders_price_from_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from jsonb_array_elements(coalesce(new.items, '[]'::jsonb)) i
    join public.products p on p.id::text = i ->> 'product_id'
    where p.variants -> 'price_from' = 'true'::jsonb or p.variants -> 'price_on_request' = 'true'::jsonb
  ) then
    raise exception 'price_on_request' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.orders_price_from_guard() from public, anon, authenticated;


-- #############################################################################
-- # migrations/20261204003800_facebook_boutique.sql
-- #############################################################################
-- =============================================================================
-- 38 · Page Facebook de la boutique (04/12/2026)
-- =============================================================================
-- Lien public : https://www.facebook.com/profile.php?id=100064137578438
-- (pied de page et page Contact, lus dans settings.store.social.facebook).
-- Rejouable : posé seulement si le lien est encore vide ou absent ; un lien saisi
-- dans Admin → Paramètres → Boutique n'est jamais remplacé. Instagram inchangé
-- (vide : aucune icône tant qu'il n'est pas connu). E-mail : déjà
-- diarraousmane719@gmail.com (migration 9), non modifié ici.

update public.settings
set value = value || jsonb_build_object(
  'social',
  coalesce(value -> 'social', '{}'::jsonb) || '{ "facebook": "https://www.facebook.com/profile.php?id=100064137578438" }'::jsonb
)
where key = 'store'
  and coalesce(value -> 'social' ->> 'facebook', '') = '';


-- #############################################################################
-- # seed.sql
-- #############################################################################
-- Généré par scripts/generate-seed.ts depuis data/products.ts : ne pas modifier à la main.
-- Catégories et produits de la fiche du client : photos du client (public/photos) ou visuels provisoires.
-- Nouvelle installation seulement : un produit ou une catégorie existants ne sont jamais modifiés.
-- Base déjà installée : supabase/import-fiche-client.sql (voir supabase/README.md).
-- Nécessite les migrations 11 (tag, free_delivery, image_bg), 16 (catégories masquées) et 33 (prix « à partir de »).

insert into public.categories (name, slug, description, image, position, is_active) values
  ('Smartphones', 'smartphones', 'Samsung, Tecno et autres marques.', '/photos/provisoire/smartphones.svg', 0, true),
  ('Téléphones à touches', 'telephones-touches', 'Téléphones à touches Itel et Tecno.', '/photos/provisoire/telephones-touches.svg', 1, true),
  ('Écouteurs et casques', 'ecouteurs-casques', 'Écouteurs sans fil et casques Bluetooth.', '/photos/casque-anc-yesido-640.webp', 2, true),
  ('Montres connectées', 'montres', 'Montres connectées pour tous les jours.', '/photos/montre-yesido-io22-600.webp', 3, true),
  ('Chargeurs et câbles', 'accessoires', 'Chargeurs, câbles, batteries externes et stations de charge.', '/photos/station-charge-3en1-627.webp', 4, true),
  ('Coques et protections', 'protections', 'Coques Samsung et Tecno, verres trempés.', '/photos/provisoire/protections.svg', 5, true),
  ('Gadgets', 'gadgets', 'Loupes d''écran et petits accessoires malins.', '/photos/provisoire/gadgets.svg', 6, true)
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Samsung Galaxy A07 128 Go', 'samsung-galaxy-a07-128go', 'Samsung Galaxy A07 neuf, 128 Go de stockage et 4 Go de RAM. Couleur selon arrivage. Garantie 1 mois.', (select id from public.categories where slug = 'smartphones'), 'Samsung', 75000, null, 4, 'neuf', null, null, false, true, true, null, false, '#ffffff', array['/photos/fournisseurs/samsung-galaxy-a07-noir.webp', '/photos/fournisseurs/samsung-galaxy-a07-vert.webp']::text[], '{}'::jsonb, array['128 Go de stockage, 4 Go de RAM', 'Couleur selon arrivage', 'Garantie 1 mois']::text[], '[["Écran","6,7 pouces"],["Appareil photo arrière","50 MP (principal) et 2 MP (secondaire)"],["Caméra frontale","8 MP"],["Vidéo","Full HD 1080p"],["Batterie","5 000 mAh, non amovible"],["Recharge","USB Type-C"],["Processeur","MediaTek Helio G99, octa-core, gravure 6 nm"],["Processeur graphique","Mali-G57 MC2"],["Wi-Fi","2,4 GHz et 5 GHz"],["Bluetooth","5.3"],["GPS","Oui"],["Prise écouteurs","Jack 3,5 mm"],["Lecteur d''empreinte","Oui"],["Double SIM","Oui"]]'::jsonb, now() + interval '0 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Samsung Galaxy A07 64 Go', 'samsung-galaxy-a07-64go', 'Samsung Galaxy A07 neuf, 64 Go de stockage et 3 Go de RAM, en noir ou en gris. Garantie 1 mois.', (select id from public.categories where slug = 'smartphones'), 'Samsung', 62500, null, 2, 'neuf', null, null, false, false, true, null, false, '#ffffff', array['/photos/fournisseurs/samsung-galaxy-a07-noir.webp']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"},{"name":"Gris","hex":"#8e8e93"}]}'::jsonb, array['64 Go de stockage, 3 Go de RAM', 'Noir ou gris', 'Garantie 1 mois']::text[], '[["Écran","6,7 pouces"],["Appareil photo arrière","50 MP (principal) et 2 MP (secondaire)"],["Caméra frontale","8 MP"],["Vidéo","Full HD 1080p"],["Batterie","5 000 mAh, non amovible"],["Recharge","USB Type-C"],["Processeur","MediaTek Helio G99, octa-core, gravure 6 nm"],["Processeur graphique","Mali-G57 MC2"],["Wi-Fi","2,4 GHz et 5 GHz"],["Bluetooth","5.3"],["GPS","Oui"],["Prise écouteurs","Jack 3,5 mm"],["Lecteur d''empreinte","Oui"],["Double SIM","Oui"]]'::jsonb, now() + interval '1 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Samsung Galaxy A17', 'samsung-galaxy-a17', 'Samsung Galaxy A17 neuf, 128 Go de stockage et 4 Go de RAM. Couleur selon arrivage. Garantie 1 mois.', (select id from public.categories where slug = 'smartphones'), 'Samsung', 95000, null, 5, 'neuf', null, null, false, true, true, null, false, '#ffffff', array['/photos/officielles/samsung-galaxy-a17-noir.webp', '/photos/officielles/samsung-galaxy-a17-noir-dos.webp', '/photos/officielles/samsung-galaxy-a17-noir-profil.webp']::text[], '{}'::jsonb, array['128 Go de stockage, 4 Go de RAM', 'Couleur selon arrivage', 'Garantie 1 mois']::text[], '[]'::jsonb, now() + interval '2 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Samsung Galaxy A16', 'samsung-galaxy-a16', 'Samsung Galaxy A16 neuf, 128 Go de stockage et 4 Go de RAM. Couleur selon arrivage. Vendu sans garantie.', (select id from public.categories where slug = 'smartphones'), 'Samsung', 80000, null, 6, 'neuf', null, null, false, false, true, null, false, '#ffffff', array['/photos/officielles/samsung-galaxy-a16-noir.webp', '/photos/officielles/samsung-galaxy-a16-gris.webp']::text[], '{}'::jsonb, array['128 Go de stockage, 4 Go de RAM', 'Couleur selon arrivage', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '3 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Samsung Galaxy Z Fold 8', 'samsung-galaxy-z-fold-8', 'Samsung Galaxy Z Fold 8 neuf, 512 Go de stockage et 16 Go de RAM. Couleur selon arrivage. Garantie 3 mois.', (select id from public.categories where slug = 'smartphones'), 'Samsung', 930000, null, 1, 'neuf', null, null, false, true, true, null, false, '#ffffff', array['/photos/fournisseurs/samsung-galaxy-z-fold-8-gris.webp', '/photos/fournisseurs/samsung-galaxy-z-fold-8-profil.webp', '/photos/fournisseurs/samsung-galaxy-z-fold-8-blanc.webp']::text[], '{}'::jsonb, array['512 Go de stockage, 16 Go de RAM', 'Couleur selon arrivage', 'Garantie 3 mois']::text[], '[]'::jsonb, now() + interval '4 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Tecno Pop 20', 'tecno-pop-20', 'Tecno Pop 20 neuf, 64 Go de stockage et 4 Go de RAM, en noir ou en gris. Vendu sans garantie.', (select id from public.categories where slug = 'smartphones'), 'Tecno', 70000, null, 5, 'neuf', null, null, false, true, true, null, false, '#ffffff', array['/photos/fournisseurs/tecno-pop-20-noir.webp']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"},{"name":"Gris","hex":"#8e8e93"}]}'::jsonb, array['64 Go de stockage, 4 Go de RAM', 'Écran 6,75 pouces, 120 Hz', 'Batterie 5 000 mAh', 'Sans garantie']::text[], '[["Écran","6,75 pouces, LCD, 720 × 1600 pixels (HD+), 120 Hz"],["Appareil photo arrière","13 MP, double flash"],["Caméra frontale","8 MP"],["Batterie","5 000 mAh"],["Charge rapide","15 W"],["Port de charge","USB Type-C"],["Processeur","UNISOC T7250, octa-core"],["Processeur graphique","Mali-G57"],["Connexions","Wi-Fi, Bluetooth, GPS, radio FM, OTG"],["Lecteur d''empreinte","Latéral"],["Télécommande infrarouge","Oui"],["Double SIM","Oui"]]'::jsonb, now() + interval '5 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Tecno Spark 40', 'tecno-spark-40', 'Tecno Spark 40 neuf, 128 Go de stockage et 6 Go de RAM. Vendu sans garantie.', (select id from public.categories where slug = 'smartphones'), 'Tecno', 90000, null, 3, 'neuf', null, null, false, true, true, null, false, '#111111', array['/photos/illustratives/tecno-spark-40.webp']::text[], '{"colors":[{"name":"Blanc cassé","hex":"#e9e4d8"},{"name":"Gris","hex":"#8e8e93"}]}'::jsonb, array['128 Go de stockage, 6 Go de RAM', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '6 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Itel T5606', 'itel-t5606', 'Itel T5606 neuf, téléphone à touches, noir. Vendu sans garantie.', (select id from public.categories where slug = 'telephones-touches'), 'Itel', 8000, null, 10, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/telephones-touches.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Téléphone à touches', 'Noir', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '7 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Itel 2167', 'itel-2167', 'Itel 2167 neuf, téléphone à touches, noir. Vendu sans garantie.', (select id from public.categories where slug = 'telephones-touches'), 'Itel', 7500, null, 5, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/telephones-touches.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Téléphone à touches', 'Noir', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '8 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Itel 2160', 'itel-2160', 'Itel 2160 neuf, téléphone à touches, noir. Vendu sans garantie.', (select id from public.categories where slug = 'telephones-touches'), 'Itel', 7000, null, 11, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/telephones-touches.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Téléphone à touches', 'Noir', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '9 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Tecno T302', 'tecno-t302', 'Tecno T302 neuf, téléphone à touches, noir. Vendu sans garantie.', (select id from public.categories where slug = 'telephones-touches'), 'Tecno', 8500, null, 6, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/telephones-touches.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Téléphone à touches', 'Noir', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '10 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Tecno T528', 'tecno-t528', 'Tecno T528 neuf, téléphone à touches, noir. Vendu sans garantie.', (select id from public.categories where slug = 'telephones-touches'), 'Tecno', 10000, null, 2, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/telephones-touches.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Téléphone à touches', 'Noir', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '11 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Casque Bluetooth Super Bass', 'casque-bluetooth-super-bass', 'Casque Bluetooth aux basses renforcées, en noir ou en orange.', (select id from public.categories where slug = 'ecouteurs-casques'), '', 10000, null, 10, 'neuf', null, null, false, true, true, 'Promo', false, '#ffffff', array['/photos/fournisseurs/casque-super-bass-noir-orange.webp']::text[], '{}'::jsonb, array['Bluetooth', 'Super Bass', 'Noir ou orange', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '12 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Casque Bluetooth Hepu', 'casque-bluetooth-hepu', 'Casque Bluetooth Hepu, noir.', (select id from public.categories where slug = 'ecouteurs-casques'), '', 10000, null, 7, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/ecouteurs-casques.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Bluetooth', 'Noir', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '13 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Écouteurs à conduction d''air', 'ecouteurs-conduction-air-yesido', 'Le son sans rien dans l''oreille, dans un format léger.', (select id from public.categories where slug = 'ecouteurs-casques'), '', 4000, null, 15, 'neuf', null, null, true, true, true, null, false, '#ffffff', array['/photos/fournisseurs/ecouteurs-conduction-air-blanc.webp']::text[], '{"colors":[{"name":"Blanc","hex":"#f2f2f0"}]}'::jsonb, array['Hors de l''oreille', 'Bluetooth 5.3', '10 h d''autonomie', 'Garantie et retour : 24 h']::text[], '[["Type","Conduction d''air, hors de l''oreille"],["Connexion","Bluetooth 5.3"],["Autonomie","10 h"]]'::jsonb, now() + interval '14 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Écouteurs sans fil', 'ecouteurs-sans-fil', 'Écouteurs sans fil avec leur boîtier de charge. Demandez-nous les modèles et coloris disponibles.', (select id from public.categories where slug = 'ecouteurs-casques'), '', 3000, null, 20, 'neuf', null, null, false, false, true, null, false, null, array['/photos/illustratives/ecouteurs-sans-fil.webp']::text[], '{"price_from":true}'::jsonb, array['De 3 000 FCFA à 10 000 FCFA selon le modèle', 'Couleur selon arrivage', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '15 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Casque P47', 'casque-p47', 'Casque P47, en noir ou en blanc et rose.', (select id from public.categories where slug = 'ecouteurs-casques'), '', 2500, null, 7, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/ecouteurs-casques.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"},{"name":"Blanc et rose","hex":"#f4d3da"}]}'::jsonb, array['Noir, ou blanc et rose', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '16 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Écouteurs toutes marques', 'ecouteurs-toutes-marques', 'Écouteurs de plusieurs marques. Prix selon le modèle : demandez-nous ceux qui sont disponibles.', (select id from public.categories where slug = 'ecouteurs-casques'), '', 1000, null, 70, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/ecouteurs-casques.svg']::text[], '{"price_from":true}'::jsonb, array['De 1 000 FCFA à 2 000 FCFA selon le modèle', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '17 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Casque Bluetooth ANC Yesido', 'casque-bluetooth-anc-yesido', 'Casque Bluetooth Yesido à réduction de bruit active.', (select id from public.categories where slug = 'ecouteurs-casques'), 'Yesido', 25000, null, 5, 'neuf', null, null, false, false, false, null, false, '#ffffff', array['/photos/casque-anc-yesido-640.webp']::text[], '{}'::jsonb, array['Réduction de bruit active (ANC)', 'Bluetooth', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '18 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Casque ANC EP07', 'casque-anc-ep07', 'Casque à réduction de bruit active : coupez-vous du bruit et profitez de votre musique.', (select id from public.categories where slug = 'ecouteurs-casques'), '', 20000, null, 10, 'neuf', null, null, false, false, false, null, false, null, array['/photos/provisoire/ecouteurs-casques.svg']::text[], '{}'::jsonb, array['Réduction de bruit 35 dB', 'Bluetooth 5.3', 'Jusqu''à 60 h d''autonomie', 'Garantie et retour : 24 h']::text[], '[["Connexion","Bluetooth 5.3"],["Réduction de bruit","Active (ANC), jusqu''à 35 dB"],["Autonomie sans ANC","50 à 60 h"],["Autonomie avec ANC","30 à 40 h"]]'::jsonb, now() + interval '19 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Montre connectée Yesido IO22', 'montre-connectee-yesido-io22', 'Une montre connectée légère et moderne : santé, sport et notifications au poignet, jusqu''à 5 jours sans recharge.', (select id from public.categories where slug = 'montres'), 'Yesido', 0, null, 0, 'neuf', null, null, true, false, true, null, false, '#ffffff', array['/photos/montre-yesido-io22-600.webp']::text[], '{"price_on_request":true}'::jsonb, array['Deux bracelets', 'Jusqu''à 5 jours d''autonomie', 'Résistante à l''eau IP67', 'Garantie et retour : 24 h']::text[], '[["Écran","Tactile HD, haute résolution, lisible même en plein soleil"],["Santé","Fréquence cardiaque, sommeil, pas et calories brûlées, entraînement multisports"],["Notifications","Appels, SMS et réseaux sociaux (WhatsApp, Facebook…)"],["Connexion","Bluetooth, compatible iOS et Android"],["Autonomie","Jusqu''à 5 jours d''utilisation, 30 jours en veille"],["Bracelet","Silicone ou métal, deux couleurs"],["Étanchéité","IP67"],["Autres","Contrôle de la musique, rappel de sédentarité, chronomètre et alarmes, localisation du téléphone"]]'::jsonb, now() + interval '20 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Chargeur 45 W pour iPhone', 'chargeur-45w-iphone', 'Chargeur 45 W pour iPhone, blanc.', (select id from public.categories where slug = 'accessoires'), '', 5000, null, 12, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/accessoires.svg']::text[], '{"colors":[{"name":"Blanc","hex":"#f2f2f0"}]}'::jsonb, array['45 W', 'Pour iPhone', 'Blanc', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '21 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Chargeur original Type-C', 'chargeur-original-type-c', 'Chargeur original Type-C, noir.', (select id from public.categories where slug = 'accessoires'), '', 3000, null, 10, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/accessoires.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Type-C', 'Noir', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '22 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Station de charge sans fil 3 en 1', 'station-charge-sans-fil-3-en-1', 'Rechargez plusieurs appareils au même endroit, montre comprise, sur une seule station. Vérifiez avec nous la compatibilité avec vos appareils.', (select id from public.categories where slug = 'accessoires'), '', 17500, null, 3, 'neuf', null, null, false, true, true, null, false, '#ffffff', array['/photos/fournisseurs/station-charge-3-en-1-noire.webp', '/photos/fournisseurs/station-charge-3-en-1-appareils.webp', '/photos/fournisseurs/station-charge-3-en-1-schema.webp', '/photos/station-charge-3en1-627.webp']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"},{"name":"Gris","hex":"#8e8e93"}]}'::jsonb, array['Charge sans fil', 'Support de montre', '3 en 1', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '23 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Mini batterie porte-clés', 'mini-batterie-porte-cles', 'Une batterie d''appoint qui tient sur votre trousseau de clés, pour Android comme pour iPhone.', (select id from public.categories where slug = 'accessoires'), '', 3500, null, 2, 'neuf', null, null, false, false, true, null, false, '#d9ebf5', array['/photos/batterie-porte-cles-640.webp']::text[], '{}'::jsonb, array['USB-C + Lightning', 'Format porte-clés', 'Couleur selon arrivage', 'Garantie et retour : 24 h']::text[], '[["Connecteurs","USB-C et Lightning intégrés"]]'::jsonb, now() + interval '24 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Chargeurs Hepu, Hoyando et Super', 'chargeurs-hepu-hoyando-super', 'Chargeurs Hepu, Hoyando et Super. Prix selon le modèle : demandez-nous celui qui convient à votre téléphone.', (select id from public.categories where slug = 'accessoires'), '', 500, null, 70, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/accessoires.svg']::text[], '{"price_from":true}'::jsonb, array['De 500 FCFA à 1 500 FCFA selon le modèle', 'Hepu, Hoyando ou Super', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '25 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Câble 3 têtes', 'cable-3-tetes', 'Câble de charge à trois têtes. Prix selon le modèle.', (select id from public.categories where slug = 'accessoires'), '', 500, null, 50, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/accessoires.svg']::text[], '{"price_from":true}'::jsonb, array['De 500 FCFA à 1 000 FCFA selon le modèle', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '26 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Batteries externes Tecno, Itel et Samsung', 'batteries-externes', 'Batteries externes Tecno, Itel et Samsung. Prix selon le modèle : demandez-nous celles qui sont disponibles.', (select id from public.categories where slug = 'accessoires'), '', 1000, null, 20, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/accessoires.svg']::text[], '{"price_from":true}'::jsonb, array['De 1 000 FCFA à 5 000 FCFA selon le modèle', 'Tecno, Itel ou Samsung', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '27 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Coques Samsung Galaxy', 'coques-samsung', 'Coques pour Samsung Galaxy A17, A16, A15, A05 et A06. Choisissez le modèle de votre téléphone.', (select id from public.categories where slug = 'protections'), '', 1000, null, 30, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/protections.svg']::text[], '{"storage":[{"label":"Galaxy A17","price":1000},{"label":"Galaxy A16","price":1000},{"label":"Galaxy A15","price":1000},{"label":"Galaxy A05","price":1000},{"label":"Galaxy A06","price":1000}],"option_label":"Modèle compatible"}'::jsonb, array['Galaxy A17, A16, A15, A05 et A06', 'Couleur selon arrivage', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '28 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Coques Tecno', 'coques-tecno', 'Coques pour Tecno Pop 20, Pop 10, Pop 9, Pop 7 et BG6. Choisissez le modèle de votre téléphone et la couleur.', (select id from public.categories where slug = 'protections'), '', 1000, null, 70, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/protections.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"},{"name":"Gris","hex":"#8e8e93"},{"name":"Orange","hex":"#e8772e"},{"name":"Bleu","hex":"#1f5fbf"}],"storage":[{"label":"Pop 20","price":1000},{"label":"Pop 10","price":1000},{"label":"Pop 9","price":1000},{"label":"Pop 7","price":1000},{"label":"BG6","price":1000}],"option_label":"Modèle compatible"}'::jsonb, array['Pop 20, Pop 10, Pop 9, Pop 7 et BG6', 'Noir, gris, orange ou bleu', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '29 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Verre trempé toutes marques', 'verre-trempe', 'Protection d''écran en verre trempé, pour toutes les marques. Prix selon le modèle de votre téléphone.', (select id from public.categories where slug = 'protections'), '', 500, null, 200, 'neuf', null, null, false, false, true, null, false, '#a6bbc2', array['/photos/illustratives/verre-trempe.webp']::text[], '{"price_from":true}'::jsonb, array['De 500 FCFA à 1 000 FCFA selon le modèle', 'Toutes marques', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '30 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Loupe d''écran', 'loupe-ecran', 'Loupe d''écran pour smartphone : l''image de votre téléphone en plus grand, pour vos vidéos.', (select id from public.categories where slug = 'gadgets'), '', 0, null, 0, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/gadgets.svg']::text[], '{"price_on_request":true}'::jsonb, array['Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '31 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Écouteurs Hepu HP-685', 'ecouteurs-hepu-hp-685', 'Écouteurs Hepu HP-685, ouverts sur l''oreille.', (select id from public.categories where slug = 'ecouteurs-casques'), 'Hepu', 12500, null, 0, 'neuf', null, null, false, false, false, null, false, null, array['/photos/fournisseurs/ecouteurs-hepu-hp-685.webp']::text[], '{}'::jsonb, array['Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '32 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Écouteurs Hepu H639', 'ecouteurs-hepu-h639', 'Écouteurs sans fil Hepu avec leur boîtier de charge.', (select id from public.categories where slug = 'ecouteurs-casques'), 'Hepu', 13500, null, 0, 'neuf', null, null, false, false, false, null, false, '#ffffff', array['/photos/fournisseurs/ecouteurs-hepu-h639.webp', '/photos/fournisseurs/ecouteurs-hepu-h639-autonomie.webp']::text[], '{}'::jsonb, array['Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '33 milliseconds'
on conflict (slug) do nothing;

insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select 'Tablette d''écriture LCD rose', 'tablette-ecriture-lcd-rose', 'Tablette d''écriture LCD rose avec son stylet.', (select id from public.categories where slug = 'gadgets'), '', 0, null, 0, 'neuf', null, null, false, false, false, null, false, '#ffffff', array['/photos/fournisseurs/tablette-ecriture-lcd-rose.webp']::text[], '{"price_on_request":true}'::jsonb, array['Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '34 milliseconds'
on conflict (slug) do nothing;

commit;
