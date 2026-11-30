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
