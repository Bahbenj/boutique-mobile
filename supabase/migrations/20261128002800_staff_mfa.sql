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
