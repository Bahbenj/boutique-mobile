# À faire avant le lancement

État au 30 novembre 2026, après l'import de la fiche remplie par le client (`reference-client/Mobile_Empire_fiche_a_remplir.pdf`, hors du dépôt). Presque tout se règle **dans l'admin**, sans toucher au code. Classé par importance.

## 0. Mise à jour de la base (une fois)

Dans Supabase → **SQL Editor** : coller **tout** `supabase/all-in-one.sql` → **Run** (migrations 33 à 35 ; la 35 corrige le message des comptes suspendus), puis **tout** `supabase/import-fiche-client.sql` → **Run**. Sans cela, le site en ligne garde l'ancien catalogue d'exemple. Détails : `supabase/README.md`, section « Catalogue de la fiche client ».

## 1. Bloquant

| # | Quoi | Où | État actuel |
| --- | --- | --- | --- |
| 1 | **Numéro WhatsApp** qui reçoit les commandes et les réparations | Admin → Paramètres → Boutique | Le client a écrit `63 51 55 82`, déjà celui du site. **À confirmer avant toute modification.** |
| 2 | **Frais de livraison par zone** (16 zones) | Admin → Paramètres → Livraison | Non fournis (le client a seulement écrit « Toutes les communes », « Toutes les régions ») : tarifs d'exemple de 1 500 à 10 000 FCFA. |
| 3 | **Livraison offerte dès 100 000 FCFA ?** | Admin → Paramètres → Livraison | Réponse du client : « Livraison est payante ». Le seuil de 100 000 FCFA est encore actif : le retirer s'il le confirme. Même question pour le **Casque Super Bass** (« Livraison offerte » et pastille « Promo », venus d'une ancienne affiche). |
| 4 | **Validation des textes légaux** (CGV hors mentions légales, retours et garantie, confidentialité) puis retrait du bandeau | `app/(site)/cgv`, `retours-garantie`, `confidentialite`, `components/sections/LegalPage.tsx` | Mentions légales (entreprise individuelle, RCCM, NIF) **fournies et affichées**. La partie 7 de la fiche (durée de garantie et de retour par type de produit) est **vide** : la page Retours et garantie garde « 7 jours » et renvoie à la garantie de chaque fiche produit. |
| 5 | **Domaine définitif et hébergement** | `NEXT_PUBLIC_SITE_URL`, `config/site.ts → url` (encore `https://www.example.com`) | Fiche : « .com », « .org », « .ml » sans nom de domaine, formule d'hébergement non choisie, « besoin de conseil ». Carte Mastercard Orange Mali disponible. Voir `DEPLOIEMENT.md`, section D. |

## 2. Important : visible par tous les clients

| # | Quoi | Où | État actuel |
| --- | --- | --- | --- |
| 6 | **Photos déjà envoyées par WhatsApp** (fiche : « Photo réelle envoyée : oui ») | Admin → Produits → la fiche → Photos | À récupérer et déposer : Casque Super Bass, Écouteurs sans fil, Casque P47, Chargeur 45 W pour iPhone, Chargeur original Type-C, Écouteurs à conduction d'air, Station 3 en 1, Mini batterie porte-clés (ces trois derniers ont déjà une photo du client, à remplacer si la nouvelle est meilleure). |
| 7 | **Photos manquantes** : 27 produits sur 32 n'ont qu'un dessin provisoire (sans texte, pictogramme du rayon) | Admin → Produits → la fiche → Photos | La fiche PDF du client ne contient **aucune photo** (vérifié : ni image ni pièce jointe) ; détail et demande au client dans la section « Photos à demander » ci-dessous. |
| 8 | **Photo des Écouteurs à conduction d'air** | Admin → Produits | La photo actuelle montre un modèle **noir**, la fiche annonce du **blanc** à 4 000 FCFA (l'ancien prix d'exemple était 15 000) : même produit ? |
| 9 | **Photos des catégories** | Admin → Catégories | Smartphones, Téléphones à touches, Coques et protections : dessins provisoires (une photo de rayon en magasin suffit). |
| 10 | **Horaires** | Admin → Paramètres → Boutique | « Tous les jours · Toujours ouvert » d'après la fiche, à confirmer ; ligne « dimanche et jours fériés » vide. |
| 11 | **Second numéro, e-mail, réseaux** | Admin → Paramètres → Boutique | Vides dans la fiche : le site garde `74 05 86 18`, l'e-mail Gmail actuel, Facebook et TikTok. Instagram : aucun. |
| 12 | **Épingle Google Maps** | Admin → Paramètres → Boutique | Vide dans la fiche : la carte montre le quartier, l'adresse affichée est « Marché de N'Tabacoro, Bamako ». |
| 13 | **Orange Money** | Admin → Paramètres → Paiement | Utilisé par le client, **numéro à venir** : à saisir puis activer (l'admin refuse l'activation sans vrai numéro). |
| 14 | **Paiement en région** | Admin → Paramètres → Paiement (texte), FAQ, CGV | Fiche : paiement à la livraison accepté « sauf les régions ». Le site l'**indique** (texte du paiement à la livraison, FAQ, CGV) mais ne le **bloque pas** : un client en région peut encore choisir le paiement à la livraison. À décider avec le client une fois Orange Money actif. |
| 15 | **Visuels de l'accueil et de la page Réparation** | `data/home.ts` (code) | 5 photos de banque d'images (Unsplash) à remplacer par des photos de la boutique (partie 8 de la fiche : rien coché). |

## Photos à demander au client

À demander sur WhatsApp, **une photo par produit, de face, sur fond clair et uni, bien nette** (2 ou 3 de plus si possible : dos, côté, dans la boîte). Un fichier par produit, avec son nom en légende. Aucune photo trouvée sur Internet n'est utilisée. À déposer dans **Admin → Produits → la fiche → Photos** : le dessin provisoire disparaît dès la première photo.

| Produit | Photos aujourd'hui | À demander |
| --- | --- | --- |
| Samsung Galaxy A07 128 Go | 0 (dessin) | le téléphone, de face et de dos (couleur reçue) |
| Samsung Galaxy A07 64 Go | 0 (dessin) | noir et gris, de face et de dos |
| Samsung Galaxy A17 | 0 (dessin) | de face et de dos |
| Samsung Galaxy A16 | 0 (dessin) | de face et de dos |
| Samsung Galaxy Z Fold 8 | 0 (dessin) | plié et déplié |
| Tecno Pop 20 | 0 (dessin) | noir et gris, de face et de dos |
| Tecno Spark 40 | 0 (dessin) | « blanc sale » et gris (confirme aussi le nom du coloris) |
| Itel T5606, Itel 2167, Itel 2160, Tecno T302, Tecno T528 | 0 (dessin) | chaque modèle de face (5 photos) |
| Casque Bluetooth Super Bass | 0 (dessin) | noir et orange (marqué « envoyée » dans la fiche : à retrouver dans WhatsApp) |
| Casque Bluetooth Hepu | 0 (dessin) | le casque noir |
| Écouteurs sans fil | 0 (dessin) | les modèles en stock avec leur boîtier (marqué « envoyée ») |
| Casque P47 | 0 (dessin) | noir, et blanc et rose (marqué « envoyée ») |
| Écouteurs toutes marques | 0 (dessin) | les modèles en stock |
| Chargeur 45 W pour iPhone | 0 (dessin) | chargeur et câble (marqué « envoyée ») |
| Chargeur original Type-C | 0 (dessin) | chargeur et câble (marqué « envoyée ») |
| Chargeurs Hepu, Hoyando et Super | 0 (dessin) | un modèle de chaque marque |
| Câble 3 têtes | 0 (dessin) | le câble déplié, les 3 embouts visibles |
| Batteries externes Tecno, Itel et Samsung | 0 (dessin) | une de chaque marque |
| Coques Samsung Galaxy | 0 (dessin) | une coque, idéalement posée sur le téléphone |
| Coques Tecno | 0 (dessin) | les 4 couleurs |
| Verre trempé toutes marques | 0 (dessin) | le verre dans son emballage |
| Écouteurs à conduction d'air | 1 (photo client, modèle **noir**) | le modèle **blanc** vendu à 4 000 FCFA |
| Station de charge 3 en 1, Mini batterie porte-clés | 1 (photo client) | une photo plus grande sur fond clair (actuelles : 600 à 800 px) |
| *Masqués* : Casque ANC EP07, Loupe d'écran | 0 (dessin) | seulement s'ils sont remis en vente |
| *Masqués* : Casque ANC Yesido, Montre Yesido IO22 | 1 (photo client) | — |

Une photo qui ne se charge plus (fichier supprimé, lien erroné) est remplacée automatiquement par un visuel neutre : le site n'affiche jamais d'image cassée.

## 3. Questions au client sur le catalogue

| # | Question | État sur le site |
| --- | --- | --- |
| 16 | **Montre Yesido IO22** (25 000 FCFA) et **Loupe d'écran** : toujours en vente ? | Masquées (catégories Montres et Gadgets masquées aussi). Réafficher : Admin → Produits, interrupteur « En vente », puis Admin → Catégories. |
| 17 | **Casque ANC Yesido** et **Casque ANC EP07** : absents de la fiche, et la question « même produit ou deux ? » est restée sans réponse. | Masqués, jamais supprimés. |
| 18 | **Prix « à partir de »** (Écouteurs sans fil 3 000 à 10 000, Écouteurs toutes marques, Chargeurs Hepu / Hoyando / Super, Câble 3 têtes, Batteries externes, Verre trempé) : quel prix pour quel modèle ? | Affichés « dès … » et commandés **sur WhatsApp seulement** (le montant d'une commande en ligne ne peut pas être corrigé ensuite). Avec la liste des modèles et leurs prix, ils deviennent commandables en ligne (options dans la fiche produit). |
| 19 | **Coques** : stock par modèle ? Couleurs des coques Samsung ? | Coques Samsung : 30 au total, « couleur selon arrivage ». Coques Tecno : 70 au total, 4 couleurs. Le client choisit son modèle sur la fiche. |
| 20 | **Tecno Spark 40** : « blanc sale » | Affiché « Blanc cassé » : confirmer le nom du coloris. |
| 21 | **Chargeur 45 W pour iPhone**, **Chargeur original Type-C**, **Batteries externes Tecno / Itel / Samsung** : produits d'origine de la marque ou compatibles ? | Noms repris de la fiche, sans marque dans le champ « Marque ». |
| 22 | **Caractéristiques** des autres téléphones (A17, A16, Z Fold 8, Spark 40, téléphones à touches) | Aucune fiche technique : seules celles du Galaxy A07 et du Tecno Pop 20 ont été écrites par le client. Celles du Z Fold 8 (partie 1 de la fiche) n'ont pas été reprises. |
| 23 | **Smartphones d'occasion** | Aucun dans la fiche : aucun sur le site. |

## 4. Réparation

| # | Question | État sur le site |
| --- | --- | --- |
| 24 | **Diagnostic à 2 000 FCFA** : payant dans tous les cas, ou déduit du prix de la réparation ? | « Diagnostic : 2 000 FCFA » affiché, sans rien promettre de plus (`data/repairs.ts`). |
| 25 | **Garantie de l'écran « selon les modèles »** : lesquels ? Durée de la garantie « avec garantie » (déblocage, transfert) ? | Affiché tel quel. |
| 26 | **Vidéos de réparation** (le client a répondu « oui ») | `data/home.ts → repairVideos` : à déposer quand il les envoie. |

## 5. À compléter ensuite

| # | Quoi | Où |
| --- | --- | --- |
| 27 | **Logo en haute définition** (fichier d'origine, idéalement vectoriel SVG) : le logo actuel est retravaillé à partir d'une image JPEG | `public/brand/` puis `node scripts/logo-variants.mjs` |
| 28 | **Image de partage** : une image provisoire est générée (logo, slogan, quartier). Une photo de la boutique ou de l'équipe serait plus parlante | remplacer `app/opengraph-image.tsx` par `app/opengraph-image.jpg` (1 200 × 630) |
| 29 | **Page À propos** : histoire de la boutique, équipe (prénoms, photo), sans rien inventer | `app/(site)/a-propos/page.tsx` |
| 30 | **Libellés des services** et conditions repris de Facebook, à valider | `data/home.ts` |
| 31 | **Premiers avis clients** (témoignages) : la section reste masquée tant qu'il n'y en a aucun | Admin → Avis clients |
| 32 | **oumistore.com** : que représente ce site ? (question restée vide) | — |
| 33 | **Validation finale** de la fiche (partie 10 : nom, date, signature) | — |

## Côté technique (une fois, au lancement)

- Supabase : `supabase/all-in-one.sql` puis `supabase/import-fiche-client.sql` (section 0), puis les réglages de `supabase/README.md`, section 6 bis (SMTP, Google, URL, **Multi-Factor TOTP activé**).
- Chaque membre de l'équipe : première connexion = activation de la double authentification (Google Authenticator), puis **un second appareil** dans Mon compte.
- Variables : `NEXT_PUBLIC_ALLOW_INDEXING=1`, sans `NEXT_PUBLIC_DEMO_BANNER` (`DEPLOIEMENT.md`, section D).
- Sauvegardes hebdomadaires et premier essai de restauration (`deploy/sauvegarde/LISEZMOI.md`).
- Annuler puis effacer les commandes de test (README Supabase, section 7 H).
