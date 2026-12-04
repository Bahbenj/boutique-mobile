# À faire avant le lancement

État au 4 décembre 2026 (démo sur Vercel prête), après la fiche du client (`reference-client/Mobile_Empire_fiche_a_remplir.pdf`) et ses réponses de suivi. Le code est à jour ; il reste surtout **des actions sur Supabase et l'hébergement**, et **des informations à demander au client**. Presque tout le reste se règle dans l'admin, sans toucher au code.

## Démo sur Vercel (4 décembre 2026)

Prête : `npm run build` et `npm run test:e2e` passent (36 parcours, 1 ignoré : session de 12 heures). Mode démo vérifié sur la version compilée : pastille « Démonstration » affichée, `noindex` partout (balise, en-tête `X-Robots-Tag`, `robots.txt` « Disallow: / »), paiement à la livraison seul actif, **Orange Money et Moov Money désactivés** dans la base le 04/12 (numéros gardés, réactivables dans Admin → Paramètres → Paiement). Aucun secret suivi par git (`.env.local` ignoré et jamais commité).

Variables Vercel (Settings → Environment Variables, environnement *Production* de la démo ; noms seulement, valeurs dans `.env.local`) :

| Variable | Démo | Remarque |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | obligatoire | même valeur qu'en local |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | obligatoire | même valeur qu'en local |
| `SUPABASE_SERVICE_ROLE_KEY` | obligatoire | secrète : cocher *Sensitive* |
| `NEXT_PUBLIC_SITE_URL` | obligatoire | **différente** : l'adresse de la démo (`https://<projet>.vercel.app`, sans `/` final), pas celle de `.env.local` |
| `NEXT_PUBLIC_DEMO_BANNER` | `1` | pastille « Démonstration » |
| `GOOGLE_AUTH_ENABLED` | `1` ou absente | **à décider** : `1` seulement après avoir ajouté l'adresse de la démo dans Supabase (Redirect URLs) et Google Cloud (origines) ; sinon absente |
| `NEXT_PUBLIC_ALLOW_INDEXING` | **ne pas créer** | absente = noindex |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | facultatives | les deux ou aucune ; domaine de la démo à ajouter au widget Cloudflare |
| `NEXT_PUBLIC_META_PIXEL_ID` | absente | pas de suivi publicitaire pendant la démo |

Après le premier déploiement : Supabase → Authentication → URL Configuration → **Redirect URLs** : ajouter `https://<projet>.vercel.app/compte/confirmer**` (liens e-mail et retour de Google), puis une commande de test (paiement à la livraison) et une connexion client.

## 0. À faire sur Supabase et l'hébergement avant la vraie mise en ligne

| # | Quoi | Comment |
| --- | --- | --- |
| 1 | **Mettre la base à jour** (migrations 33 à 37 et catalogue) | Supabase → SQL Editor : coller **tout** `supabase/all-in-one.sql` → Run, puis **tout** `supabase/import-fiche-client.sql` → Run. Message attendu : « Fiche client importée : 30 produits en vente, 5 masqués » (ou « Mise à jour de suivi appliquée » sur une base déjà importée). Sans cela, le site en ligne garde l'ancien catalogue, la livraison « offerte » et le paiement à la livraison en région. Détails : `supabase/README.md`. |
| 2 | **Vérifier les comptes suspendus** après la migration 35 | `select count(*) from auth.users where banned_until = 'infinity';` doit donner 0 ; le test e2e « compte suspendu » passe alors. |
| 3 | **Domaine définitif et hébergement** | `NEXT_PUBLIC_SITE_URL` (sans elle : adresse de production Vercel, puis `localhost` ; plus aucune adresse d'exemple dans `config/site.ts`). Fiche : « .com, .org, .ml » sans nom choisi, formule non choisie, « besoin de conseil ». Voir `DEPLOIEMENT.md`, section D. |
| 4 | **Variables de lancement** | `NEXT_PUBLIC_ALLOW_INDEXING=1`, sans `NEXT_PUBLIC_DEMO_BANNER` (pastille « Démonstration » ; sur mobile, elle est désormais à droite, sous les boutons, et ne touche plus le logo). |
| 5 | **Réglages Auth** | `supabase/README.md`, section 6 bis (SMTP, Google, URL, Multi-Factor TOTP activé). |
| 6 | **Test de la session de 12 heures** | Seul e2e ignoré : demande `supabase/tests/e2e-horloge.sql` sur un projet Supabase de test. |
| 7 | **Sauvegardes** | Hebdomadaires, et un premier essai de restauration (`deploy/sauvegarde/LISEZMOI.md`). |
| 8 | **Commandes de test** | Annuler puis effacer (README Supabase, section 7 H). |
| 8 bis | **Bandeau d'annonce « -10% sur tous les produits »** | Affiché en haut du site par la base de démonstration (Admin → Paramètres → Annonce), alors qu'**aucune promotion n'existe** : les prix restent pleins. Le retirer, ou créer la promotion (Admin → Promotions), avant d'ouvrir le site au public. Rien n'a été modifié. |
| 8 ter | **Paiements mobiles** | Orange Money et Moov Money **désactivés** pour la démo (04/12, numéros gardés). Au lancement : les réactiver seulement avec les numéros confirmés par le client (point 10). |
| 8 quater | **Connexion Google en production** | Google est activé dans Supabase (04/12). Avant le lancement : domaine définitif dans Google Cloud (origines) et Supabase (Site URL, Redirect URLs), écran de consentement **publié** (*In production*), `GOOGLE_AUTH_ENABLED=1` sur l'hébergement. Détail : `DEPLOIEMENT.md`, « Connexion avec Google ». |
| 8 quinquies | **Passage démo → lancement** | Retirer `NEXT_PUBLIC_DEMO_BANNER`, créer `NEXT_PUBLIC_ALLOW_INDEXING=1`, `NEXT_PUBLIC_SITE_URL` = domaine définitif, Turnstile activé (les deux clés), puis *Redeploy*. Effacer les commandes et comptes de démonstration (README Supabase, section 7 H). |

## 1. À demander au client (par WhatsApp)

### Bloquant pour vendre

| # | Question | État sur le site |
| --- | --- | --- |
| 9 | **Prix et stock de la montre Yesido IO22 et de la loupe d'écran** (en vente, mais absents de sa fiche) | Affichées « Prix sur demande », sans stock, commande sur WhatsApp seulement. Avec un prix et un stock : Admin → Produits → la fiche, saisir le prix et le stock, couper « Prix sur demande ». |
| 10 | **Numéros Orange Money et Moov Money** (numéros inchangés) | Ils se règlent dans **Admin → Paramètres → Paiement** : une ligne par mode (Orange Money, Moov Money…), champ « Numéro ou compte » et interrupteur « Activé » ; l'admin refuse d'activer un mode sans vrai numéro. Dans la base de démonstration (.env.local), Orange Money et Moov Money ont un numéro enregistré mais sont **désactivés** depuis le 04/12 (démo) : vérifier que ce sont les bons numéros du client avant de les réactiver. **Régions** : plus aucun paiement en ligne ni à la livraison, quel que soit ce réglage : « Finir sur WhatsApp », Orange Money après le dépôt du colis avec la photo du bordereau (réponse du client). **Bamako** : un mode activé reste proposé à côté du paiement à la livraison ; le désactiver dans l'admin si le client ne veut que le paiement à la livraison à Bamako. |
| 11 | **Grille de livraison** (prix selon le quartier) | Aucun montant affiché : « Livraison payante, le prix dépend de votre quartier, confirmé avec vous sur WhatsApp avant l'envoi ». Frais des zones à 0 : **ne saisir aucun frais** dans Admin → Paramètres → Livraison tant que le client ne veut pas d'affichage (un frais saisi s'afficherait et serait facturé). |
| 12 | **Prix par modèle** des produits « à partir de » (écouteurs sans fil 3 000 à 10 000, écouteurs toutes marques, chargeurs Hepu / Hoyando / Super, câble 3 têtes, batteries externes, verre trempé) | Affichés « dès … », commandés sur WhatsApp. Avec la liste des modèles et prix : options dans la fiche produit, ils deviennent commandables en ligne. |
| 13 | **Délai d'échange des smartphones neufs** (et durée de garantie de la partie 7 de la fiche) | Accessoires et téléphones d'occasion : 24 h (confirmé, affiché). Smartphones neufs : garantie de chaque fiche (1 mois, 3 mois ou sans) ; le « 7 jours » a été retiré, la page dit « contactez-nous ». |
| 14 | **Validation des textes légaux** (CGV hors mentions légales, Retours et garantie, Confidentialité) | Bandeau « texte type » encore affiché ; confidentialité : durées, hébergeur, déclaration APDP. |

### Coordonnées et présentation

| # | Question | État sur le site |
| --- | --- | --- |
| 15 | **E-mail de la boutique** | L'adresse Gmail actuelle reste affichée. |
| 16 | **Instagram** : y a-t-il un compte ? | Facebook affiché depuis le 04/12 (page de la boutique, pied de page et Contact) ; Instagram masqué tant qu'il n'est pas connu ; TikTok `@mobile__empire` affiché. |
| 17 | **Épingle du plan** | Le lien Apple Plans fourni fonctionne (vérifié) mais s'appelle « Position d'Ousmane Diarra », à Kati : proposer une épingle au nom de Mobile Empire. La carte du site utilise sa position (12.558590, -7.854281). |
| 18 | **Second numéro** `74 05 86 18` | Toujours affiché (affiche du client) ; à confirmer ou retirer. |
| 19 | **Horaires** | Lundi – samedi « Toujours ouvert » (fiche), dimanche 9 h – 20 h (confirmé). Jours fériés ? |
| 20 | **Casque Super Bass** : pastille « Promo » encore valable ? | Vient d'une ancienne affiche ; sa « livraison offerte » a été retirée. |
| 21 | **Casques ANC Yesido et EP07** | Masqués (consigne du client : Hepu et P47 sont les modèles actuels). |
| 22 | **« Blanc sale » du Tecno Spark 40** | Affiché « Blanc cassé ». |
| 23 | **Chargeur 45 W pour iPhone, chargeur original Type-C, batteries Tecno / Itel / Samsung** : d'origine ou compatibles ? | Noms repris de la fiche, sans marque dans le champ « Marque ». |
| 24 | **Caractéristiques** des autres téléphones | Seules celles du Galaxy A07 et du Tecno Pop 20 sont publiées. |
| 25 | **Logo d'origine** (fichier plus grand ou vectoriel) | Le logo 3D est en place ; son motif fait 130 px, donc l'icône de 512 px est un peu douce. |
| 26 | **Page À propos**, **témoignages**, **autres vidéos de réparation** | Sections prêtes ; une vidéo d'atelier attend l'accord (section « Vidéo d'atelier »). |
| 27 | **Validation finale de la fiche** (partie 10 : nom, date, signature) | — |

## Photos à demander au client

À demander sur WhatsApp, **une photo par produit, de face, sur fond clair et uni, bien nette** (2 ou 3 de plus si possible : dos, côté, dans la boîte), un fichier par produit avec son nom en légende. La fiche PDF ne contenait **aucune photo** (vérifié : ni image ni pièce jointe). Les seules images trouvées sur Internet sont des visuels officiels de marque ou des images de banque libre, toutes marquées « Image illustrative » sur le site (provenance : `CREDITS-IMAGES.md`). À déposer dans **Admin → Produits → la fiche → Photos** : le dessin provisoire (sans texte) disparaît dès la première photo.

| Produit | Photos aujourd'hui | À demander |
| --- | --- | --- |
| **Montre connectée Yesido IO22** (en vente) | 1 (photo du client, deux montres) | une photo du modèle vendu, fond clair |
| **Loupe d'écran** (en vente) | 0 (dessin) | la loupe, de face et dépliée |
| Samsung Galaxy A07 128 Go | 2 visuels de la marque (noir, vert) | ses photos du téléphone reçu |
| Samsung Galaxy A07 64 Go | 1 visuel de la marque (noir) | noir et gris, de face et de dos |
| Samsung Galaxy A17 | 3 visuels officiels Samsung (noir, CREDITS-IMAGES.md) | ses photos ; **confirmer la version 4G** (SM-A175) |
| Samsung Galaxy A16 | 2 visuels officiels Samsung (noir, gris, CREDITS-IMAGES.md) | ses photos ; **confirmer la version 4G** (SM-A165) |
| Samsung Galaxy Z Fold 8 | 3 visuels de la marque (gris, profil, blanc avec texte) | plié et déplié |
| Tecno Pop 20 | 1 visuel de la marque (noir) | noir et gris, de face et de dos |
| Tecno Spark 40 | 1 visuel officiel Tecno (blanc, de dos, « Image illustrative ») | ses photos « blanc sale » et grise ; **confirmer le coloris** (Veil White ? Titanium Grey ?) |
| Itel T5606, Itel 2167, Itel 2160, Tecno T302, Tecno T528 | 0 (dessin) : aucune image officielle en ligne | chaque modèle de face (5 photos) |
| Casque Bluetooth Super Bass | 1 visuel fournisseur (noir et orange, même casque que son affiche « Super Bass ») | sa photo du casque |
| Casque Bluetooth Hepu | 0 (dessin) | le casque noir |
| Écouteurs sans fil | 1 image de banque libre (Pexels, sans marque, « Image illustrative ») | les modèles en stock avec leur boîtier (marqué « envoyée ») |
| Casque P47 | 0 (dessin) | noir, et blanc et rose (marqué « envoyée ») |
| Écouteurs toutes marques | 0 (dessin) | les modèles en stock |
| Chargeur 45 W pour iPhone | 0 (dessin) | chargeur et câble (marqué « envoyée ») |
| Chargeur original Type-C | 0 (dessin) | chargeur et câble (marqué « envoyée ») |
| Chargeurs Hepu, Hoyando et Super | 0 (dessin) | un modèle de chaque marque |
| Câble 3 têtes | 0 (dessin) | le câble déplié, les 3 embouts visibles |
| Batteries externes Tecno, Itel et Samsung | 0 (dessin) | une de chaque marque |
| Coques Samsung Galaxy | 0 (dessin) | une coque, idéalement posée sur le téléphone |
| Coques Tecno | 0 (dessin) | les 4 couleurs |
| Verre trempé toutes marques | 1 image de banque libre (Pexels, sans marque, « Image illustrative ») | le verre dans son emballage |
| Écouteurs à conduction d'air | 1 visuel fournisseur (blanc, texte anglais incrusté) ; l'ancienne photo noire Yesido est retirée, la marque aussi | sa photo du modèle blanc, sans texte ; marque et modèle |
| Station de charge 3 en 1 | 3 visuels fournisseur (noire) + son ancienne photo (argentée) | sa photo, fond clair |
| Mini batterie porte-clés | 1 (photo client, petite) | une photo plus grande sur fond clair |
| Photos des catégories Smartphones, Téléphones à touches, Coques et protections | dessin | une photo de rayon en magasin |
| Accueil et page Réparation | hero : vitrines du catalogue (téléphones, accessoires) et logo ; 1 photo d'atelier Unsplash sans marque (scène « Réparé », pages Réparation et À propos) | photos de la boutique, de l'atelier, de l'équipe |
| *Masqués* : casques ANC Yesido et EP07 | 1 et 0 | seulement s'ils sont remis en vente |
| *Masqués* : brouillons Hepu HP-685, Hepu H639, tablette LCD | visuels du client (section « Brouillons masqués ») | une photo de chaque, fond clair |

Les visuels de marques ou de fournisseurs (`public/photos/fournisseurs/`, envoyés par le client le 30/11/2026), les visuels officiels (`public/photos/officielles/`) et les images illustratives (`public/photos/illustratives/`) sont **provisoires** et portent la mention « Image illustrative » sous la photo : à remplacer par ses vraies photos dès qu'il les envoie (Admin → Produits → la fiche → Photos). La mention disparaît d'elle-même avec la nouvelle photo.

### Visuels reçus et mis de côté (`reference-client/photos/`)

| Fichier | Pourquoi | À demander au client |
| --- | --- | --- |
| `…6.41.06_PM_3` (Tecno Pop 20 **bleu**) | sa fiche : Pop 20 noir et gris seulement | vend-il aussi le Pop 20 bleu ? |
| `…6.41.06_PM_2` (affiche des 4 coloris du Pop 20) | affiche promotionnelle, pas une photo produit | — |
| `…6.41.06_PM` (Galaxy A07 **vert**) | gardé sur l'A07 128 Go (couleur selon arrivage), pas sur l'A07 64 Go (noir et gris) | l'A07 64 Go existe-t-il en vert ? |
| `…6.41.05_PM` | logo 3D, déjà utilisé | — |
| `WhatsApp Unknown 2026-11-30 at 6.42.48 PM.zip` et `6.49.33 PM.zip` (Téléchargements) | contenu listé sans extraction le 03/12 : 9 images (téléphones, 18 h 41) et 9 images + la vidéo (accessoires, 18 h 46–47), **identiques octet pour octet** (CRC32) aux fichiers déjà copiés dans `reference-client/photos/` : rien de nouveau, rien intégré | — |

### Brouillons masqués (import version 6) : confirmer le nom et le prix, puis publier depuis l'admin

Créés **masqués** (invisibles du public, refusés à la commande) avec la mention « Image illustrative ». Pour chacun : **confirmer le nom et le prix, puis publier depuis l'admin** (Admin → Produits → la fiche : nom, prix, stock, puis interrupteur « En vente »).

| Produit (masqué) | Visuels | À confirmer |
| --- | --- | --- |
| Écouteurs Hepu HP-685 | `…6.47.03_PM` (bandes noires retirées) | confirmer le nom et le prix, puis publier depuis l'admin. Prix provisoire **12 500 FCFA** (lu sur l'ancienne boutique), stock 0 ; l'ancienne boutique disait « H685 ». |
| Écouteurs Hepu H639 | `…6.47.03_PM_2` (boîtier, image principale) et `…6.47.03_PM_1` (« Autonomie 5 jours », seconde image) | confirmer le nom et le prix, puis publier depuis l'admin. **H639** (visuel) ou **H649** (ancienne boutique) ? Prix provisoire **13 500 FCFA**, stock 0. Sont-ils différents du « Casque Bluetooth Hepu » de la fiche ? |
| Tablette d'écriture LCD rose | `…6.46.59_PM` (zone blanche du produit, capture de statut rognée) | confirmer le nom et le prix, puis publier depuis l'admin. En « prix sur demande » (commande sur WhatsApp seulement) tant que le prix manque. |

### Vidéo d'atelier

`public/photos/videos/atelier-reparation.mp4` / `.webm` (9 s, muette, 680 et 750 Ko) et son aperçu : prête sur /reparation, **masquée** (`config/site.ts → features.workshopVideo: false`). **Obtenir l'accord du technicien filmé (son visage est visible) et du client avant publication**, le noter ici, puis passer le réglage à `true`.

Accord pour la vidéo d'atelier : *pas encore obtenu.*

Recherche sur Internet du 03/12/2026 (sites officiels des marques et banque d'images libre Pexels, jamais de boutique) : provenance, licence et raisons des refus dans `CREDITS-IMAGES.md`.

Une photo qui ne se charge plus (fichier supprimé, lien erroné) est remplacée automatiquement par un visuel neutre : le site n'affiche jamais d'image cassée.

## 2. Fait (30 novembre 2026)

Catalogue de la fiche (30 produits en vente, 5 masqués dont 3 brouillons, import rejouable) ; prix « à partir de » et « sur demande » commandés sur WhatsApp ; tarifs de réparation, diagnostic 2 000 FCFA payant même sans réparation ; mentions légales (entreprise individuelle, RCCM, NIF) ; adresse « Marché de N'Tabacoro » ; WhatsApp 63 51 55 82 ; livraison sans montant ni gratuité ; pas de paiement à la livraison en région (bloqué aussi en base) ; garantie et retour 24 h des accessoires ; dimanche 9 h – 20 h ; sans Facebook ni Instagram ; itinéraire Apple Plans ; plus aucun numéro de démo ; logo 3D (en-tête, icônes, image de partage) ; suspension de compte lisible par Supabase ; vitesse et téléphones (04/12 : Lighthouse mobile 97 à 100 sur les pages principales, plan Google chargé au clic, barre d'achat fixe sur la fiche, champs à 16 px, fiches produit protégées d'une erreur 500 à la régénération) ; zones tactiles de 44 px et aucun texte coupé à 360 px (revérifié le 03/12 sur 35 pages : site, compte, admin ; liens isolés du compte et du tableau de bord agrandis, boutons de la page Contact à 44 px). Aucune mention d'oumistore.com sur le site.
