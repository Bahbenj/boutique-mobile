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
