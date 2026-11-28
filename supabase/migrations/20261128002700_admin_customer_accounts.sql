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
