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
