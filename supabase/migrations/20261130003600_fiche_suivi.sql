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
