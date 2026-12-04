-- =============================================================================
-- 38 · Page Facebook de la boutique (04/12/2026)
-- =============================================================================
-- Lien public : https://www.facebook.com/profile.php?id=100064137578438
-- (pied de page et page Contact, lus dans settings.store.social.facebook).
-- Rejouable : posé seulement si le lien est encore vide ou absent ; un lien saisi
-- dans Admin → Paramètres → Boutique n'est jamais remplacé. Instagram inchangé
-- (vide : aucune icône tant qu'il n'est pas connu). E-mail : déjà
-- diarraousmane719@gmail.com (migration 9), non modifié ici.

update public.settings
set value = value || jsonb_build_object(
  'social',
  coalesce(value -> 'social', '{}'::jsonb) || '{ "facebook": "https://www.facebook.com/profile.php?id=100064137578438" }'::jsonb
)
where key = 'store'
  and coalesce(value -> 'social' ->> 'facebook', '') = '';
