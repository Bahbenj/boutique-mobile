-- =============================================================================
-- FACULTATIF, projet Supabase de TEST seulement (jamais dans all-in-one.sql) :
-- « horloge » des parcours e2e. Permet à npm run test:e2e de vieillir la
-- session d'un compte de test (e2e-…@example.com) pour prouver, sur la vraie
-- base, qu'une session admin de plus de 12 heures est refusée. Sans ce fichier,
-- ce test est sauté (la règle reste prouvée par npm run test:sql).
-- Clé de service seulement ; refuse tout compte qui n'est pas un compte de test.
-- Pour retirer : drop function public.e2e_age_staff_session(uuid, integer);
-- =============================================================================

create or replace function public.e2e_age_staff_session(p_user uuid, p_minutes integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not exists (select 1 from auth.users where id = p_user and email like 'e2e-%@example.com') then
    raise exception 'not_a_test_account';
  end if;
  update auth.sessions set created_at = now() - make_interval(mins => p_minutes) where user_id = p_user;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.e2e_age_staff_session(uuid, integer) from public, anon, authenticated;
grant execute on function public.e2e_age_staff_session(uuid, integer) to service_role;
