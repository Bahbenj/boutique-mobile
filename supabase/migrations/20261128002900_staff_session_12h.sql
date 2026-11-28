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
