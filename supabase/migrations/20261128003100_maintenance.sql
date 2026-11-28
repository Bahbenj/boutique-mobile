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
