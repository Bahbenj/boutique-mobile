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
