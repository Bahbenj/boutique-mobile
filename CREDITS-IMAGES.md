# Provenance des images produit

Toutes ces images sont **provisoires : à remplacer par la vraie photo du client** (Admin → Produits → la fiche → Photos). Une photo déposée dans l'admin n'est jamais écrasée par l'import (`supabase/import-fiche-client.sql`).

## Visuels officiels trouvés sur Internet (`public/photos/officielles/`)

Originaux gardés hors du dépôt dans `reference-client/web/`, traités par `node scripts/photos-officielles.mjs` (fond blanc, marges retirées, WebP 1200 px au plus, qualité 80). Aucune retouche du produit.

| Produit | Fichiers | Page d'origine | Date | Confiance |
| --- | --- | --- | --- | --- |
| Samsung Galaxy A17 | `samsung-galaxy-a17-noir.webp` (face et dos), `-noir-dos.webp`, `-noir-profil.webp` | Samsung (site officiel, Irlande) : https://www.samsung.com/ie/smartphones/galaxy-a/galaxy-a17-black-128gb-sm-a175fzkbeub/ (images `images.samsung.com`, galerie du SM-A175FZKBEUB) | 03/12/2026 | **certain** pour le modèle : « Galaxy A17 » (SM-A175, 4G), même nom que le catalogue ; la version 5G s'appelle « Galaxy A17 5G ». Couleur noire ; le catalogue dit « couleur selon arrivage ». **À confirmer** : que le client vend bien la version 4G. |
| Samsung Galaxy A16 | `samsung-galaxy-a16-noir.webp`, `samsung-galaxy-a16-gris.webp` | Samsung Newsroom Corée (communiqué de presse officiel du 28/11/2024, « Galaxy A16 LTE ») : https://news.samsung.com/kr/%EC%82%BC%EC%84%B1%EC%A0%84%EC%9E%90-%EA%B0%A4%EB%9F%AD%EC%8B%9C-a16-lte-%EA%B5%AD%EB%82%B4-%EC%B6%9C%EC%8B%9C (visuels produit noir et gris ; les photos de lancement n'ont pas été reprises) | 03/12/2026 | **certain** pour le modèle : « Galaxy A16 » (LTE, SM-A165), même nom que le catalogue ; la 5G s'appelle « Galaxy A16 5G ». Le catalogue dit « couleur selon arrivage ». **À confirmer** : version 4G. |

## Visuels envoyés par le client (`public/photos/fournisseurs/`)

Visuels de marques ou de fournisseurs reçus sur WhatsApp le 30/11/2026 (`reference-client/photos/`, `node scripts/photos-fournisseurs.mjs`) : Galaxy A07, Z Fold 8, Tecno Pop 20, casque Super Bass, écouteurs à conduction d'air, station de charge 3 en 1. Détail et images mises de côté : `A-FAIRE-AVANT-LANCEMENT.md`.

## Photos du client (`public/photos/*.webp`)

Photos publiées par le client (montre Yesido IO22, station de charge 3 en 1 argentée, mini batterie porte-clés…), traitées par `npm run photos:optimize`.

## Recherches sans résultat retenu (03/12/2026)

| Produit | Pourquoi aucune image |
| --- | --- |
| Tecno Spark 40 | page officielle trouvée (tecno-mobile.com, Spark 40 : Ink Black, Titanium Grey, Veil White, Mirage Blue), mais aucune image n'est nommée par couleur : impossible d'être sûr laquelle est « Gris » (Titanium Grey ?) et laquelle « Blanc cassé » (Veil White ?) ; images sur fond dégradé sombre. |
| Itel T5606, Itel 2167, Itel 2160, Tecno T302, Tecno T528 | aucune page officielle (itel-life.com, tecno-mobile.com) : seulement des boutiques et places de marché (Jumia, Flipkart, revendeurs), exclues. |
| Casque Bluetooth Hepu, Casque P47, Écouteurs sans fil, Écouteurs toutes marques | modèle exact inconnu (Hepu : quel casque ? P47 : produit sans marque vendu par des places de marché ; écouteurs : plusieurs modèles). |
| Chargeur 45 W pour iPhone, Chargeur original Type-C, Chargeurs Hepu / Hoyando / Super, Batteries externes Tecno / Itel / Samsung | marque ou modèle exact inconnus. |
| Verre trempé, Câble 3 têtes, Coques Samsung, Coques Tecno, Loupe d'écran | aucune image neutre sous licence libre (Wikimedia Commons) qui corresponde au produit sans marque d'un autre fabricant ni personne : visuel neutre gardé. |
