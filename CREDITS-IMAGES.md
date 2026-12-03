# Provenance des images produit

Toutes ces images sont **provisoires : à remplacer par la vraie photo du client** (Admin → Produits → la fiche → Photos) et portent la mention « Image illustrative » sous la photo, qui disparaît avec la vraie photo. Une photo déposée dans l'admin n'est jamais écrasée par l'import (`supabase/import-fiche-client.sql`).

## Visuels officiels trouvés sur Internet (`public/photos/officielles/`)

Originaux gardés hors du dépôt dans `reference-client/web/`, traités par `node scripts/photos-officielles.mjs` (fond blanc, marges retirées, WebP 1200 px au plus, qualité 80). Aucune retouche du produit.

| Produit | Fichiers | Page d'origine | Date | Confiance |
| --- | --- | --- | --- | --- |
| Samsung Galaxy A17 | `samsung-galaxy-a17-noir.webp` (face et dos), `-noir-dos.webp`, `-noir-profil.webp` | Samsung (site officiel, Irlande) : https://www.samsung.com/ie/smartphones/galaxy-a/galaxy-a17-black-128gb-sm-a175fzkbeub/ (images `images.samsung.com`, galerie du SM-A175FZKBEUB) | 03/12/2026 | **certain** pour le modèle : « Galaxy A17 » (SM-A175, 4G), même nom que le catalogue ; la version 5G s'appelle « Galaxy A17 5G ». Couleur noire ; le catalogue dit « couleur selon arrivage ». **À confirmer** : que le client vend bien la version 4G. |
| Samsung Galaxy A16 | `samsung-galaxy-a16-noir.webp`, `samsung-galaxy-a16-gris.webp` | Samsung Newsroom Corée (communiqué de presse officiel du 28/11/2024, « Galaxy A16 LTE ») : https://news.samsung.com/kr/%EC%82%BC%EC%84%B1%EC%A0%84%EC%9E%90-%EA%B0%A4%EB%9F%AD%EC%8B%9C-a16-lte-%EA%B5%AD%EB%82%B4-%EC%B6%9C%EC%8B%9C (visuels produit noir et gris ; les photos de lancement n'ont pas été reprises) | 03/12/2026 | **certain** pour le modèle : « Galaxy A16 » (LTE, SM-A165), même nom que le catalogue ; la 5G s'appelle « Galaxy A16 5G ». Le catalogue dit « couleur selon arrivage ». **À confirmer** : version 4G. |

## Images illustratives (`public/photos/illustratives/`)

Affichées avec la mention **« Image illustrative »** sous la photo (fiche, grille, panier). Originaux hors du dépôt dans `reference-client/web/`, traités par `node scripts/photos-illustratives.mjs` : recadrage seulement (aucune déformation ni retouche), WebP 1200 px au plus, qualité 80. **Provisoires : à remplacer par la vraie photo du client.**

| Produit | Fichier | Page d'origine | Licence | Date | Confiance |
| --- | --- | --- | --- | --- | --- |
| Tecno Spark 40 | `tecno-spark-40.webp` (image entière) | Tecno (site officiel) : https://www.tecno-mobile.com/ug/phones/product-detail/product/spark-40/ — fichier `images-color-5-r-2-pc-1.jpg` (`d13pvy8xd75yde.cloudfront.net/global/phones/spark-go-2/spark-40/assets/`) | visuel promotionnel officiel de la marque, pour présenter le produit qu'elle fabrique ; pas de licence libre | 03/12/2026 | **modèle certain** (Spark 40, page officielle). **Coloris incertain** : aucune image du site n'est nommée par couleur ; celle-ci montre un dos blanc (Veil White ?), le catalogue dit « Blanc cassé » et « Gris ». D'où la mention « Image illustrative ». Fond dégradé sombre d'origine (pas d'image sur fond clair sur le site). |
| Écouteurs sans fil | `ecouteurs-sans-fil.webp` (recadré : boîtier et écouteurs) | Pexels, « A Pair of Wireless Earbuds », Lorencius Stefanus : https://www.pexels.com/photo/a-pair-of-wireless-earbuds-7417547/ | [Licence Pexels](https://www.pexels.com/license/) : usage commercial gratuit, attribution non obligatoire (faite ici) ; modification autorisée | 03/12/2026 | **type seulement** (écouteurs sans fil noirs et boîtier, aucune marque visible). Pas le modèle vendu (« plusieurs modèles »). |
| Verre trempé toutes marques | `verre-trempe.webp` (recadré : le verre tenu à la main ; le téléphone de marque posé à côté est hors cadre) | Pexels, « Hand Holding Tempered Glass », Rann Vijay : https://www.pexels.com/photo/hand-holding-tempered-glass-7742507/ | [Licence Pexels](https://www.pexels.com/license/) : usage commercial gratuit, attribution non obligatoire (faite ici) ; modification autorisée | 03/12/2026 | **type seulement** (verre trempé à bord noir, aucune marque visible ; une main, aucun visage). |

## Images écartées (03/12/2026)

| Image | Pourquoi |
| --- | --- |
| Pexels 288479 (verre trempé fissuré) | iPhone reconnaissable (bouton d'accueil) : autre marque. |
| Pexels 6889216, 3825517, 983831 (écouteurs) | AirPods / EarPods : produits Apple. |
| Pexels 33298188 (écouteurs sans fil noirs) | inscriptions réglementaires et référence d'un fabricant lisibles dans le boîtier. |
| Pexels 994870 (écouteurs filaires) | logo OPPO sur les écouteurs, et écran de téléphone allumé. |
| Pexels 7742552, 374117 (coques) | logo sur une coque ; coques d'iPhone (forme des objectifs), alors que le produit est pour Samsung ou Tecno. |
| Pexels 3921708, 3921630 (chargeurs) | chargeur blanc alors que le « Chargeur original Type-C » est noir ; adaptateurs de voyage et batterie dans le cadre. |
| Pexels 3639031, 3921711 | adaptateurs de prise seuls, câble seul : pas un chargeur. |
| Pexels 8296051 (loupe) | icône Facebook à l'écran. |
| Tecno Spark 40 : autres images du site officiel | dos bleu ou noir (coloris non vendus), photo de mode avec une personne, main tenant le téléphone. |

## Visuels envoyés par le client (`public/photos/fournisseurs/`)

Visuels de marques ou de fournisseurs reçus sur WhatsApp le 30/11/2026 (`reference-client/photos/`, `node scripts/photos-fournisseurs.mjs`) : Galaxy A07, Z Fold 8, Tecno Pop 20, casque Super Bass, écouteurs à conduction d'air, station de charge 3 en 1 ; et, pour des produits **masqués** en attendant le client, écouteurs Hepu HP-685 (bandes noires retirées), Hepu H639 (2 visuels) et tablette d'écriture LCD rose (capture de statut rognée sur le produit). Détail et images mises de côté : `A-FAIRE-AVANT-LANCEMENT.md`.

## Accueil et page Réparation (`data/home.ts`)

- **Vitrines du hero** (`public/photos/accueil/`, `node scripts/photos-accueil.mjs`) : composées des visuels du catalogue ci-dessous (Galaxy A17, Galaxy A07, Tecno Pop 20, Galaxy Z Fold 8 ; casque Super Bass, station de charge 3 en 1), chacun entier sur fond blanc. Dernière scène : logo 3D Mobile Empire (`public/brand/`).
- **Photo d'atelier** (scène « Réparé », pages Réparation et À propos, accueil) : Unsplash `1581092921461-eab62e97a780` (`images.unsplash.com`), [Licence Unsplash](https://unsplash.com/license) : usage commercial gratuit, attribution non obligatoire. Réparation d'une carte électronique, mains seulement, aucune marque visible. Provisoire : à remplacer par une photo de l'atelier du client.

## Photos du client (`public/photos/*.webp`)

Photos publiées par le client (montre Yesido IO22, station de charge 3 en 1 argentée, mini batterie porte-clés…), traitées par `npm run photos:optimize`.

## Produits encore sans image (visuel neutre gardé, 03/12/2026)

| Produit | Pourquoi |
| --- | --- |
| Itel T5606, Itel 2167, Itel 2160, Tecno T302, Tecno T528 | aucune page ni communiqué officiels (itel-life.com : pages introuvables hors d'une liste russe d'autres modèles ; tecno-mobile.com : T302 et T528 seulement cités dans une déclaration de conformité, sans image) ; seulement des boutiques et places de marché, exclues. |
| Casque Bluetooth Hepu, Chargeurs Hepu / Hoyando / Super, Casque P47, Chargeur 45 W pour iPhone, Batteries externes Tecno / Itel / Samsung | produits d'une marque précise : aucune image officielle de cette marque trouvée ; une image d'une autre marque est exclue. |
| Écouteurs toutes marques | seules images libres trouvées : écouteurs Apple ou OPPO (logo). |
| Chargeur original Type-C | aucune image libre d'un chargeur Type-C **noir** sans marque (seulement des chargeurs blancs ou des adaptateurs). |
| Câble 3 têtes | aucune image libre d'un câble à trois embouts (Pexels, Wikimedia Commons). |
| Coques Samsung Galaxy, Coques Tecno | images libres trouvées : coques d'iPhone ou avec un logo ; une coque d'une autre forme tromperait. |
| Loupe d'écran | aucune image libre de loupe d'écran pour téléphone (les résultats « loupe » sont des loupes à main ou une icône Facebook). |

Banques d'images : Pexels consultée par recherche puis téléchargement direct des fichiers ; pages Unsplash, Pexels et Pixabay et leurs API inaccessibles sans clé depuis cet ordinateur (protection anti-robots), donc Unsplash et Pixabay non vérifiées.
