-- =============================================================================
-- 34 · Infos de la boutique d'après la fiche du client (30 novembre 2026)
-- =============================================================================
-- Rejouable. Chaque valeur n'est remplacée que si elle est encore celle posée
-- par les migrations précédentes (ou vide) : une saisie du commerçant dans
-- Admin → Paramètres n'est jamais écrasée.
--   • mentions légales (CGV) : entreprise individuelle, RCCM, NIF
--   • adresse : « Marché de N'Tabacoro » (quartier et ville inchangés)
--   • horaires : « Toujours ouvert » (TODO client : à confirmer)
--   • paiement à la livraison : pas dans les régions (texte affiché au client)
-- NON modifiés, en attente du client : numéro WhatsApp et téléphones, frais
-- de livraison par zone, seuil de livraison offerte, Orange Money (numéro à venir).

update public.settings
  set value = value
    || case
         when coalesce(value -> 'legal' ->> 'form', '') = ''
          and coalesce(value -> 'legal' ->> 'rccm', '') = ''
          and coalesce(value -> 'legal' ->> 'nif', '') = ''
         then '{ "legal": { "form": "Entreprise individuelle", "rccm": "MA.kti.2025.A421", "nif": "025054653L" } }'::jsonb
         else '{}'::jsonb
       end
    || case
         when coalesce(value -> 'address' ->> 'street', '') in ('', 'Près de l''école fondamentale')
         then jsonb_build_object('address', coalesce(value -> 'address', '{}'::jsonb) || '{ "street": "Marché de N''Tabacoro" }'::jsonb)
         else '{}'::jsonb
       end
    || case
         when value -> 'hours' is null or value -> 'hours' = '[{ "days": "Tous les jours", "time": "8h – 21h" }]'::jsonb
         then '{ "hours": [{ "days": "Tous les jours", "time": "Toujours ouvert" }] }'::jsonb
         else '{}'::jsonb
       end
  where key = 'store';

-- Paiement à la livraison : texte d'origine complété (Bamako seulement)
update public.settings s
  set value = jsonb_set(
    s.value,
    '{methods}',
    (
      select jsonb_agg(
        case
          when m ->> 'id' = 'cod' and m ->> 'instructions' = 'Vous payez en espèces au livreur, après avoir vérifié le colis.'
          then m || '{ "instructions": "Vous payez en espèces au livreur, après avoir vérifié le colis. À Bamako seulement : pour une livraison en région, nous convenons du paiement avec vous sur WhatsApp." }'::jsonb
          else m
        end
        order by i
      )
      from jsonb_array_elements(s.value -> 'methods') with ordinality as e(m, i)
    )
  )
  where s.key = 'payment' and jsonb_typeof(s.value -> 'methods') = 'array' and jsonb_array_length(s.value -> 'methods') > 0;
