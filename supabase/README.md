# Mise en place de Supabase

À faire une seule fois, environ 15 minutes. Rien à installer sur l'ordinateur : tout se fait dans le navigateur.

## 1. Créer le projet

1. Créez un compte sur [supabase.com](https://supabase.com), puis **New project**.
2. Région : **West EU (Paris)** ou **Central EU (Frankfurt)**, les plus proches du Mali.
3. Choisissez un mot de passe de base de données fort et gardez-le dans un gestionnaire de mots de passe.

## 2. Exécuter les migrations

**Le plus simple :** ouvrez `supabase/all-in-one.sql`, copiez tout son contenu, collez-le dans **SQL Editor** et cliquez sur **Run**. Ce fichier contient toutes les migrations, puis les produits d'exemple, dans une seule transaction : en cas d'erreur, rien n'est appliqué. Vous pouvez le relancer sans risque, même sur une base déjà installée : il n'écrase jamais ce que vous avez saisi dans l'admin. Après toute modification d'un fichier SQL, régénérez-le avec `npm run db:all-in-one`.

**Ou bien, fichier par fichier :**

Dans Supabase : **SQL Editor** → **New query**. Pour chaque fichier de `supabase/migrations/`, **dans l'ordre** :

1. `20261124000100_schema.sql`
2. `20261124000200_security.sql`
3. `20261124000300_orders.sql`
4. `20261124000400_storage_settings.sql`
5. `20261124000500_storage_admin_select.sql` (permet de supprimer et remplacer des photos depuis l'admin)
6. `20261124000600_grants.sql` (droits d'accès des rôles de l'API). Indispensable sur les projets Supabase récents, qui n'en accordent plus automatiquement : sans elle, l'admin affiche « permission denied for table … ».
7. `20261125000700_dashboard.sql` (statistiques du tableau de bord)
8. `20261125000800_mali.sql` (francs CFA, zones de livraison du Mali, numéros +223, modes de paiement)
9. `20261125000900_mobile_empire.sql` (avis clients, paiement à la livraison seul par défaut, coordonnées du magasin)
10. `20261125001000_facebook.sql` (adresse, sous-titre et description repris de la page Facebook)
11. `20261125001100_storefront.sql` (pastille, livraison offerte et fond des photos par produit ; `place_order` applique la livraison offerte)
12. `20261125001200_order_history.sql` (historique des statuts de commande : qui et quand, lecture admin uniquement)
13. `20261125001300_repair_requests.sql` (demandes de réparation du formulaire de /reparation : création par le serveur seul, 3 demandes par heure et par numéro au plus ; l'admin ne modifie que le statut, le devis et les notes)
14. `20261125001400_dashboard_repairs.sql` (tableau de bord : statistiques des commandes et des demandes de réparation)
15. `20261125001500_products_admin.sql` (prix promo avec dates de début et de fin facultatives ; les anciens prix barrés deviennent des promos ; `place_order` facture le prix promo en cours et refuse un produit sans prix)
16. `20261125001600_categories_admin.sql` (catégories masquables : une catégorie masquée disparaît du site avec ses produits et ne peut plus être commandée ; une catégorie qui contient des produits ne peut plus être supprimée)
17. `20261125001700_promotions.sql` (promotions datées sur un produit, une catégorie ou tout le site ; codes promo avec minimum, nombre d'utilisations et expiration, appliqués par `place_order` ; la commande garde le code et la remise)
18. `20261125001800_stock.sql` (seuil « stock faible » réglable ; historique des mouvements de stock écrit par la base : ventes, annulations, ajustements avec motif, qui et quand)
19. `20261125001900_customers.sql` (liste des clients calculée à partir des commandes et des demandes de réparation, recherche par téléphone ou par nom, réservée à l'admin)
20. `20261125002000_team_roles.sql` (rôles Propriétaire, Gérant, Vendeur : les comptes déjà présents deviennent propriétaires ; le vendeur n'accède qu'aux commandes, réparations et stock ; seul le propriétaire gère l'équipe)
21. `20261126002100_activity_log.sql` (journal d'activité : chaque modification faite dans l'admin, avec son auteur et l'avant / après ; lisible par le propriétaire seul)
22. `20261126002200_promo_code_attempts.sql` (codes promo : 10 essais ratés par heure et par visiteur au plus, contre les devinettes ; l'adresse IP n'est jamais enregistrée, seulement une empreinte)
23. `20261126002300_customer_accounts.sql` (comptes clients : profils créés à l'inscription, commandes et réparations rattachées au compte, `place_order` réservé aux clients connectés à l'e-mail confirmé, chaque client ne voit que ses commandes, limites anti-robots)
24. `20261126002400_product_reviews.sql` (avis produits des clients connectés : note, recommandation, photos, « Achat vérifié », modération avant publication, réponse de la boutique, signalement d'abus ; témoignages existants inchangés)
25. `20261126002500_customer_addresses.sql` (carnet d'adresses des clients, 10 au plus ; consignes pour le livreur et position copiées dans la commande ; `place_order` inchangée)
26. `20261128002600_security_hardening.sql` (5 commandes par heure et par compte, 20 photos d'avis par jour et par client)
27. `20261128002700_admin_customer_accounts.sql` (comptes clients dans l'admin : liste, fiche, export, suspension, suppression)
28. `20261128002800_staff_mfa.sql` (double authentification obligatoire pour l'équipe)
29. `20261128002900_staff_session_12h.sql` (session admin de 12 heures)
30. `20261128003000_order_idempotency.sql` (anti-doublon de commande)
31. `20261128003100_maintenance.sql` (mode maintenance : commandes fermées)
32. `20261128003200_staff_login_journal.sql` (journal des connexions à l'admin)
33. `20261130003300_price_from.sql` (prix « à partir de » : un produit dont le prix dépend du modèle se commande sur WhatsApp, jamais en ligne ; titre du choix d'option, ex. « Modèle compatible » pour une coque)
34. `20261130003400_fiche_boutique.sql` (fiche du client : mentions légales des CGV, adresse « Marché de N'Tabacoro », horaires « Toujours ouvert », paiement à la livraison réservé à Bamako ; seulement si ces réglages ont encore leur valeur d'exemple. WhatsApp, téléphones, frais de livraison et Orange Money ne sont pas touchés)
35. `20261130003500_ban_date_finie.sql` (suspension d'un compte client : fin du ban dans 100 ans au lieu de `infinity`, que Supabase Auth ne sait pas lire : le client suspendu voit enfin « Ce compte est suspendu » ; les comptes déjà suspendus restent refusés ; droits inchangés)
36. `20261130003600_fiche_suivi.sql` (réponses de suivi du client : frais d'exemple des zones à 0 et plus de livraison offerte (prix selon le quartier, confirmé sur WhatsApp), dimanche 9 h – 20 h, plus de lien Facebook, itinéraire Apple Plans et position exacte, plus de numéro Mobile Money d'exemple ; paiement à la livraison refusé pour une zone « région » (`orders_cod_region_guard`, `cod_not_in_region`) ; seulement si ces réglages ont encore leur valeur d'exemple)
37. `20261130003700_price_on_request.sql` (« prix sur demande » : ni prix ni stock affichés, commande sur WhatsApp ; refusé en ligne comme le prix « à partir de »)

Ouvrez le fichier, copiez tout son contenu, collez-le dans l'éditeur, cliquez sur **Run**. Vous devez obtenir « Success. No rows returned ».

Puis, pour le catalogue, faites de même avec `supabase/seed.sql`. Ce fichier peut être relancé sans créer de doublons.

> Alternative en ligne de commande : `npx supabase link --project-ref <ref>` puis `npx supabase db push`.

### Catalogue de la fiche client (30 novembre 2026)

Le catalogue vient de la fiche remplie par le client (`reference-client/Mobile_Empire_fiche_a_remplir.pdf`, hors du dépôt) : **30 produits en vente** (smartphones, téléphones à touches, casques et écouteurs, montre, chargeurs, coques, loupe…) et **5 masqués** : casques ANC Yesido et EP07 (le client vend désormais les modèles Hepu et P47) et 3 brouillons dont le nom et le prix restent à confirmer (écouteurs Hepu HP-685 et H639, tablette d'écriture LCD), à publier depuis l'admin. La montre Yesido IO22 et la loupe d'écran sont en vente en « prix sur demande » : sa fiche ne donne ni leur prix ni leur stock. La source unique est `data/products.ts` ; `npm run seed:generate` en tire deux fichiers :

| Fichier | Pour | Comportement |
| --- | --- | --- |
| `supabase/seed.sql` (inclus dans `all-in-one.sql`) | une **nouvelle** installation | ajoute ce qui manque, ne modifie jamais un produit ou une catégorie existants |
| `supabase/import-fiche-client.sql` | une base **déjà installée** (anciens produits d'exemple) | met à jour la base d'après la fiche, une seule fois |

**Base déjà installée** : dans **SQL Editor**, collez d'abord **tout** `supabase/all-in-one.sql` → **Run** (migrations 33 à 37 ; sans elles l'import s'arrête avec « Base pas à jour »), puis **tout** `supabase/import-fiche-client.sql` → **Run**. Le message « Fiche client importée : 30 produits en vente, 2 masqués » s'affiche dans l'onglet **Messages** (« Mise à jour de suivi appliquée » sur une base déjà importée en version 1).

**Après un SQL collé dans SQL Editor, le site ne le voit pas tout de suite** : contrairement à l'admin, SQL Editor ne vide pas le cache du catalogue (« use cache », relu au plus tard après 1 h). Pour le voir aussitôt :
- en local : arrêtez **tous** les serveurs (`next dev` compris, qui garde son propre cache dans `.next/dev`), supprimez `.next`, puis `npm run build && npm run start` ;
- en ligne : `bash /srv/mobile-empire/repo/deploy/mise-a-jour.sh --redemarrer` (serveur privé) ou « Redeploy » sur Vercel ;
- ou modifiez n'importe quel produit dans l'admin puis annulez : chaque action de l'admin vide le cache du catalogue.

Vérification : la ligne `import_fiche_client` de la table `settings` doit porter la **version 5** (`select value from settings where key = 'import_fiche_client';`). Une version plus ancienne veut dire que le dernier `import-fiche-client.sql` n'a pas encore été collé.

Ce que fait l'import, dans une seule transaction (en cas d'erreur, rien n'est appliqué) :

- **upsert par slug** : un produit déjà en base (ex. `casque-bluetooth-super-bass`) reçoit le nom, le prix, le stock, les couleurs, les options, les points forts, les caractéristiques et la catégorie de la fiche ; sinon il est créé. Les **photos**, le fond des photos, la pastille, la livraison offerte, « Mis en avant » et « Nouveau » déjà réglés dans l'admin sont **gardés**. Une promo de l'admin encore inférieure au nouveau prix est gardée, sinon retirée ;
- montre, loupe et les deux casques ANC : **masqués**, jamais supprimés ;
- anciens exemples génériques (`smartphone-samsung`, `smartphone-tecno`) : **supprimés s'ils n'ont jamais été commandés**, sinon seulement masqués (les commandes gardent leur lien) ;
- nouvelle catégorie « Téléphones à touches », placée après Smartphones ; une catégorie qui n'a plus aucun produit en vente est **masquée** ;
- **version 2** (réponses de suivi) : sur une base déjà importée, seulement des ajouts ciblés : montre et loupe réaffichées en « prix sur demande » (prix et stock en base gardés), catégories Montres et Gadgets réaffichées, « Garantie et retour : 24 h » ajouté aux accessoires ;
- chaque changement de stock est inscrit dans **Admin → Stock → Historique** (« Ajustement », motif « Fiche client du 30/11/2026 ») ;
- le numéro WhatsApp et les frais de livraison ne sont **pas** touchés.

**Rejouable** : l'import pose le marqueur `import_fiche_client` (table `settings`). Un second passage ne modifie plus rien (« Fiche client déjà importée »), pour ne jamais écraser le stock vendu ni un prix changé depuis dans l'admin. Pour le réappliquer volontairement (fiche corrigée, avant toute vente) : `delete from public.settings where key = 'import_fiche_client';` puis relancez-le.

Vérification : `select slug, price, stock, is_active, variants ->> 'price_from' as des from public.products order by created_at;` liste les 30 produits en vente, dont `verre-trempe` (500, `true`) et `samsung-galaxy-a07-128go` (75000, stock 4) ; `select value from public.settings where key = 'import_fiche_client';` montre `"version": 6`.

Les produits sans photo du client gardent un **visuel provisoire** (`/photos/provisoire/…svg`) à remplacer depuis l'admin (liste dans `A-FAIRE-AVANT-LANCEMENT.md`).

### Base encore plus ancienne (produits d'exemple des premières versions)

`seed.sql` n'écrase jamais un produit existant. Si votre base contient encore des produits d'exemple des toutes premières versions (iPhone 15 Pro, Tecno Camon 30, AirPods Pro…) et que vous ne les avez **pas** modifiés, supprimez-les avant l'import ci-dessus :

```sql
delete from public.products where slug in (
  -- 1re version
  'iphone-15-pro', 'samsung-galaxy-s24-ultra', 'iphone-13', 'samsung-galaxy-a55',
  'xiaomi-redmi-note-13-pro', 'iphone-12-pro-occasion', 'iphone-11-occasion', 'iphone-xs-occasion',
  'samsung-galaxy-s21-ultra-occasion', 'airpods-pro-2', 'ecouteurs-sans-fil-anc',
  'chargeur-rapide-usb-c-20w', 'coque-fibre-aramide', 'casque-bluetooth',
  -- 2e version
  'tecno-camon-30', 'tecno-spark-20-pro', 'iphone-13-occasion', 'casque-bluetooth-oraimo',
  'coque-antichoc-verre-trempe', 'chargeur-samsung-25w',
  -- 3e version (renommés ou remplacés depuis les visuels du client)
  'casque-bluetooth-jbl', 'ecouteurs-jbl-tour-pro-2', 'montre-connectee', 'chargeur-sans-fil'
);
delete from public.categories c
  where slug in ('neufs', 'occasion', 'ecouteurs', 'casques')
    and not exists (select 1 from public.products p where p.category_id = c.id);
```

Les commandes déjà passées ne sont pas touchées (elles gardent une copie des articles). Une catégorie qui contient encore des produits n'est pas supprimée.

Le site se met à jour tout seul : chaque modification dans l'admin invalide le cache du catalogue, et une commande passée sur le site apparaît dans **Admin → Commandes** avec son numéro. Après un import fait dans le SQL Editor (hors de l'admin), le catalogue du site se met à jour dans l'heure ; pour le voir tout de suite, modifiez puis réenregistrez n'importe quel produit dans l'admin.

## 3. Créer le compte administrateur

1. **Authentication** → **Users** → **Add user** → **Create new user**.
2. Saisissez l'e-mail et un mot de passe fort, puis cochez **Auto Confirm User**.
3. Donnez-lui le rôle admin : **SQL Editor**, puis exécutez la requête suivante en remplaçant l'e-mail :

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'vous@exemple.com';
```

Ce compte est **propriétaire** (rôle par défaut d'une ligne ajoutée ainsi). Les employés s'ajoutent ensuite depuis l'admin : **Paramètres → Équipe** (rôle Gérant ou Vendeur), sans passer par le SQL Editor.

Le résultat doit indiquer « 1 row ». Pour retirer l'accès : `delete from public.admins where user_id = (select id from auth.users where email = '…');`

4. **Laissez l'inscription ouverte** (Authentication → Sign In / Providers → **Allow new users to sign up** : activé) : les clients créent leur compte sur le site. L'administration ne dépend jamais d'un simple compte : il faut une ligne dans `public.admins` **et** la double authentification.
5. **Première connexion à `/admin`** : après le mot de passe, l'écran « Protégez votre accès » affiche un QR code. Installez **Google Authenticator** (ou Microsoft Authenticator, 2FAS) sur votre téléphone, scannez, tapez le code à 6 chiffres. Ensuite, chaque connexion demande ce code. Ajoutez tout de suite un **second appareil** (Mon compte → Double authentification) : sans lui, un téléphone perdu vous bloque (procédure de secours : `DEPLOIEMENT.md`, « Réinitialiser la double authentification »).

## 4. Coller les clés

**Project Settings** → **API Keys** (ou **API**).

1. À la racine du projet, copiez `.env.example` en `.env.local`.
2. Remplissez les trois valeurs. **Copiez chaque clé avec le bouton « Copier » du tableau de bord**, en cliquant d'abord sur « Reveal » pour la clé secrète. Ne la sélectionnez pas à la main : l'affichage est raccourci, et une clé tronquée provoque l'erreur « Invalid API key ».
   - `NEXT_PUBLIC_SUPABASE_URL` : Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` : clé `anon` / `publishable`
   - `SUPABASE_SERVICE_ROLE_KEY` : clé `service_role` / `secret`. **Elle est secrète** : ne l'envoyez à personne et ne la mettez jamais dans le code.
3. Redémarrez `npm run dev`.
4. En production, saisissez les mêmes trois variables chez l'hébergeur (par exemple Vercel → Settings → Environment Variables), puis redéployez.

## 5. Vérifier

Ouvrez `/admin` : la page de connexion s'affiche. Connectez-vous : **Admin → Produits** liste 35 produits, dont 30 en vente, et **Admin → Catégories** 7 catégories visibles (Smartphones, Téléphones à touches, Écouteurs et casques, Montres connectées, Chargeurs et câbles, Coques et protections, Gadgets). Le tableau de bord indique 0 commande.

Puis :

- **Admin → Paramètres** : les 16 zones de livraison du Mali (communes de Bamako, régions) avec leurs frais d'exemple. **Saisissez vos vrais tarifs**, ajoutez des villes si besoin (« Ajouter une zone ») et désactivez celles que vous ne desservez pas. Seul le **paiement à la livraison** est activé ; les autres modes (Orange Money, Moov Money, Wave…) s'activent ici le jour venu, avec votre numéro. Chaque enregistrement s'applique immédiatement à la page Commande du site.
- **Admin → Avis clients** : vide au départ. La section « Avis » de l'accueil n'apparaît qu'après la publication d'un premier avis réel.

## 6. Meta Pixel (publicités Facebook / Instagram)

Facultatif. Dans **Meta Events Manager** → **Sources de données** → votre pixel, copiez son identifiant (une quinzaine de chiffres), puis ajoutez-le dans `.env.local` **et** chez l'hébergeur :

```
NEXT_PUBLIC_META_PIXEL_ID=123456789012345
```

Redéployez (l'identifiant est intégré au moment de la compilation). Laissé vide, le pixel est désactivé et aucun script Facebook n'est chargé. Pour vérifier : extension **Meta Pixel Helper** de Chrome, ou **Events Manager** → **Tester les événements**. Événements envoyés : PageView, ViewContent (fiche produit), AddToCart, InitiateCheckout (page Commande) et Purchase + Lead (commande validée).

## 6 bis. Comptes clients : réglages Google Cloud et Supabase

Les clients doivent avoir un compte pour **valider** une commande (le panier reste libre). À faire **une fois**, dans cet ordre. `<DOMAINE>` = l'adresse du site en ligne (ex. `https://www.mobile-empire.ml`), `<REF>` = l'identifiant du projet Supabase (dans son URL : `https://<REF>.supabase.co`).

### a. E-mails : un vrai serveur d'envoi (indispensable)

Sans réglage, Supabase n'envoie les e-mails (confirmation, lien de connexion, mot de passe oublié) **qu'aux membres de votre équipe Supabase**, et seulement quelques-uns par heure : vos clients ne les recevraient pas.

1. Créez un compte chez un service d'envoi d'e-mails (ex. Brevo ou Resend, offres gratuites suffisantes au début) et validez votre nom de domaine chez lui (il vous donne des lignes DNS à ajouter).
2. Supabase → **Authentication → Emails → SMTP Settings** → **Enable custom SMTP** : hôte, port, identifiant et mot de passe fournis par ce service ; expéditeur `Mobile Empire <ne-pas-repondre@votre-domaine>`.
3. **Authentication → Rate Limits** : « Rate limit for sending emails » à 30 par heure (augmentez si besoin).

### b. Google Cloud (bouton « Continuer avec Google »)

4. https://console.cloud.google.com → créez un projet « Mobile Empire ».
5. **Google Auth Platform → Branding** (écran de consentement) : nom de l'application « Mobile Empire », e-mail d'assistance, logo (facultatif), liens vers `<DOMAINE>`, `<DOMAINE>/confidentialite` et `<DOMAINE>/cgv` ; **Authorized domains** : votre domaine (ex. `mobile-empire.ml`) et `supabase.co`.
6. **Audience** : type **External**, puis **Publish app** (sinon seuls les « test users » peuvent se connecter).
7. **Data access** : gardez uniquement `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` (pas de validation Google nécessaire pour ces trois-là).
8. **Clients → Create client** → **Web application**, nom « Site Mobile Empire » :
   - **Authorized JavaScript origins** : `<DOMAINE>` et `http://localhost:3000` ;
   - **Authorized redirect URIs** : `https://<REF>.supabase.co/auth/v1/callback`.
   Copiez le **Client ID** et le **Client secret**.

### c. Supabase → Authentication

9. **Sign In / Providers → Email** : activé ; **Confirm email** : activé ; **Secure email change** : activé ; **Minimum password length** : 8 ; **Password requirements** : lettres et chiffres. **Prevent use of leaked passwords** : activé si votre offre le permet.
10. **Sign In / Providers → Google** : activé ; collez le Client ID et le Client secret de l'étape 8. Laissez « Skip nonce checks » désactivé. Puis, côté site, **`GOOGLE_AUTH_ENABLED=1`** (sans elle, le bouton reste masqué ; `DEPLOIEMENT.md`, « Connexion avec Google »).
11. **URL Configuration** :
    - **Site URL** : `<DOMAINE>` ;
    - **Redirect URLs** (ajoutez les deux) : `<DOMAINE>/compte/confirmer**` et `http://localhost:3000/compte/confirmer**`.
12. **Emails → Templates** (remplacez le lien de chaque modèle ; le reste du texte est libre, en français) :
    - **Confirm signup** — sujet « Confirmez votre adresse e-mail » ; lien :
      `<a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email">Confirmer mon adresse</a>`
    - **Magic Link** — sujet « Votre lien de connexion » ; lien :
      `<a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email">Me connecter</a>`
    - **Reset Password** — sujet « Nouveau mot de passe » ; lien :
      `<a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=recovery">Choisir un nouveau mot de passe</a>`
    Ces liens fonctionnent même si le client ouvre l'e-mail sur un autre appareil que celui de l'inscription.
13. **Attack Protection** (facultatif) : CAPTCHA (Cloudflare Turnstile) si des robots créent des comptes malgré les limites du site (5 inscriptions et 10 connexions ratées par heure et par appareil).
13 bis. **Multi-Factor** (Authentication → Multi-Factor, ou Sign In / Providers → Multi-Factor selon la version du tableau de bord) : **TOTP (App Authenticator)** sur **Enabled** (c'est le réglage par défaut, gratuit ; ne le désactivez jamais : l'admin deviendrait inaccessible). Laissez **Phone** désactivé (payant, inutile). « Maximum number of MFA factors per user » : 10 (défaut).
13 ter. **Rate Limits** : laissez « Token verifications » à sa valeur par défaut (ou plus bas) ; le site limite en plus à 5 codes faux par membre (blocage 15 minutes) et à 5 mots de passe faux par e-mail sur l'admin.

### d. Le site

14. Dans `.env.local` (et chez l'hébergeur) : `NEXT_PUBLIC_SITE_URL=<DOMAINE>` (sans `/` final), puis redéployez. En local, laissez vide.
15. Collez `supabase/all-in-one.sql` dans **SQL Editor** → **Run** (migration 23 : profils, commandes rattachées aux comptes).

## 6 ter. Démo en ligne sur Vercel, puis lancement

Guide complet de mise en ligne (Vercel ou serveur privé Linux, HTTPS, mises à jour, retour arrière) : `DEPLOIEMENT.md` à la racine du dépôt.

### Variables à créer (Vercel → projet → Settings → Environment Variables)

| Nom | Valeur | Où la trouver |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<REF>.supabase.co` | Supabase → Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | clé `anon` / `publishable` | Supabase → Project Settings → API Keys |
| `SUPABASE_SERVICE_ROLE_KEY` | clé `service_role` / `secret` (**secrète**, cochez « Sensitive ») | même page, bouton « Reveal » puis « Copier » |
| `NEXT_PUBLIC_SITE_URL` | l'adresse de la démo, ex. `https://mobile-empire-demo.vercel.app` (sans `/` final) | Vercel → projet → Settings → Domains |
| `NEXT_PUBLIC_DEMO_BANNER` | `1` pendant la démo | (choix) |
| `NEXT_PUBLIC_ALLOW_INDEXING` | **ne pas créer** pendant la démo | `1` au lancement seulement |
| `NEXT_PUBLIC_META_PIXEL_ID` | facultatif, à laisser vide pendant la démo | Meta Events Manager |

Les variables `NEXT_PUBLIC_*` sont intégrées à la compilation : après tout changement, **Deployments → Redeploy**.

### Connexion des clients sur la démo

Supabase → **Authentication → URL Configuration** : **Site URL** = l'adresse de la démo, et ajoutez dans **Redirect URLs** `https://<adresse-de-la-démo>/compte/confirmer**` (gardez celle de `localhost`). Sans cette ligne, les liens des e-mails et le retour de Google renvoient vers la Site URL et échouent. Pour Google, ajoutez aussi l'adresse de la démo dans **Authorized JavaScript origins** (section 6 bis, étape 8). Les adresses de prévisualisation de Vercel (`…-git-…vercel.app`) changent à chaque déploiement : la connexion n'y fonctionne pas, montrez toujours l'adresse principale.

### Ce que la démo empêche

Tant que `NEXT_PUBLIC_ALLOW_INDEXING` n'est pas `1` : `robots.txt` interdit tout, chaque page porte `<meta name="robots" content="noindex, nofollow">` et l'en-tête `X-Robots-Tag: noindex, nofollow`. Oublier la variable ne peut donc jamais exposer la démo.

### Le jour du lancement

1. Domaine définitif dans Vercel ; `NEXT_PUBLIC_SITE_URL` = ce domaine.
2. `NEXT_PUBLIC_ALLOW_INDEXING=1`, supprimez `NEXT_PUBLIC_DEMO_BANNER`, puis **Redeploy**.
3. Supabase URL Configuration et Google Cloud : le nouveau domaine (section 6 bis).
4. Vérifiez `<DOMAINE>/robots.txt` : `Allow: /` et `Disallow: /admin`, `/compte`, `/commande`.
5. Remplacez `url` dans `config/site.ts` (encore `https://www.example.com`), il sert de repli.

## 6 quater. Tests automatiques

| Commande | Ce qu'elle vérifie | Base utilisée |
| --- | --- | --- |
| `npm run test:sql` | toutes les règles SQL (prix, stock, droits, limites, avis, adresses…), `all-in-one.sql` rejoué deux fois ; sécurité de l'admin : sans code (aal1) refusé partout, avec code accepté, vendeur sans accès aux comptes clients, compte suspendu bloqué, session de plus de 12 h refusée (horloge simulée), blocage après 5 mauvais codes, nouveau code pour les actions sensibles ; anti-doublon de commande (même clé = une commande), mode maintenance (aucune commande par aucun chemin), journal des connexions (propriétaire seul, limite, 90 jours) | Postgres en mémoire (rien n'est écrit chez Supabase) |
| `npm run audit:db` | liste des droits : RLS de chaque table, GRANT, politiques, fonctions exécutables par rôle | Postgres en mémoire |
| `npm run build && npm run test:e2e` | `parcours.spec.ts` (18) : admin (connexion avec double authentification, catégorie, produit avec photo, commande jusqu'à « Livrée », avis, réparation, stock, code promo, toutes les pages, rôle vendeur), client sur téléphone (inscription, bouton WhatsApp de la fiche, commande avec adresse enregistrée et sans doublon après une réponse perdue et un double clic, Mon compte, avis vérifié, réparation, suppression du compte). `securite.spec.ts` (14) : activation imposée puis code, aucune page sans code, API directe (visiteur, client, admin sans code → « permission denied »), vendeur sans comptes clients, fiche journalisée, export avec un nouveau code (code faux refusé), suspension, 5 codes faux → blocage (session déjà ouverte comprise), 5 mots de passe faux → blocage, rappel de fin de session et brouillon (horloge du navigateur), session de plus de 12 h refusée (voir ci-dessous), déconnexion de tous les appareils, cookies HttpOnly, réinitialisation par le propriétaire, journal des connexions (échecs et réussites, propriétaire seul), mode maintenance (site, API, réouverture) | **votre projet Supabase** (`.env.local`), **à jour** (`all-in-one.sql`, jusqu'à la dernière migration : sinon les parcours s'arrêtent tout de suite avec ce message) |

`test:e2e` crée des comptes `e2e-…@example.com` confirmés par la clé de service (aucun e-mail envoyé), un produit et une catégorie `e2e-…`, une commande et une réparation aux numéros 70 00 00 01 / 70 00 00 02, puis **efface tout à la fin**, même en cas d'échec. Après un arrêt brutal : `npm run test:e2e:clean`. Les numéros CMD-… et REP-… avancent d'un cran à chaque passage : à lancer sur une base de recette, ou avant l'ouverture. Rapport détaillé (captures, traces) : `npx playwright show-report`. Il faut Google Chrome installé ; ailleurs, `E2E_CHANNEL=chromium` après `npx playwright install chromium`.

Session de plus de 12 heures sur la vraie base : Supabase ne permet pas de vieillir une session depuis l'API. Sur un projet **de test** (jamais celui de la boutique), collez une fois `supabase/tests/e2e-horloge.sql` dans le SQL Editor : le parcours vieillit alors la session d'un compte `e2e-…` de 12 h 05 et vérifie le refus du site et de la base. Sans ce fichier, ce parcours est sauté (la règle reste prouvée par `npm run test:sql`). La fonction refuse tout compte qui n'est pas `e2e-…@example.com`.

## 7. Recette de bout en bout (à faire après chaque grande mise à jour)

Comptez 30 minutes. Notez ce qui ne se passe pas comme indiqué, avec une capture d'écran.

### A. Base de données

1. **SQL Editor → New query** : collez tout `supabase/all-in-one.sql` → **Run**. Attendu : « Success. No rows returned ». En cas d'erreur, rien n'est appliqué : envoyez le message d'erreur complet.
2. Vérifiez que tout est en place (chaque ligne doit afficher `true`) :
   ```sql
   select 'zones de livraison' as quoi, to_regclass('public.delivery_zones') is not null as ok
   union all select 'avis', to_regclass('public.reviews') is not null
   union all select 'historique des commandes', to_regclass('public.order_status_history') is not null
   union all select 'demandes de réparation', to_regclass('public.repair_requests') is not null
   union all select 'livraison offerte par produit', exists (select 1 from information_schema.columns where table_name = 'products' and column_name = 'free_delivery')
   union all select 'promo datée', exists (select 1 from information_schema.columns where table_name = 'products' and column_name = 'promo_ends_at')
   union all select 'catégories masquables', exists (select 1 from information_schema.columns where table_name = 'categories' and column_name = 'is_active')
   union all select 'promotions et codes promo', to_regclass('public.promo_codes') is not null
   union all select 'historique du stock', to_regclass('public.stock_movements') is not null
   union all select 'liste des clients', to_regprocedure('public.admin_customers(text, text, integer)') is not null
   union all select 'rôles d''équipe', exists (select 1 from information_schema.columns where table_name = 'admins' and column_name = 'role')
   union all select 'journal d''activité', to_regclass('public.activity_log') is not null
   union all select 'comptes clients', to_regclass('public.profiles') is not null
   union all select 'avis produits', to_regclass('public.product_reviews') is not null
   union all select 'carnet d''adresses', to_regclass('public.customer_addresses') is not null
   union all select 'limite de commandes', exists (select 1 from pg_trigger where tgname = 'orders_rate_guard')
   union all select 'double authentification de l''admin', to_regprocedure('public.staff_gate()') is not null
   union all select 'session admin de 12 heures', to_regprocedure('public.staff_session_hours()') is not null
   union all select 'comptes clients (admin)', to_regprocedure('public.admin_customer_accounts_list(text, text, boolean, boolean, boolean, text, integer, integer)') is not null
   union all select 'prix « à partir de » (migration 33)', to_regprocedure('public.orders_price_from_guard()') is not null
   union all select 'mentions légales (migration 34)', (select value -> 'legal' ->> 'rccm' <> '' from public.settings where key = 'store')
   union all select 'aucun ban illisible (migration 35)', not exists (select 1 from auth.users where banned_until = 'infinity')
   union all select 'refus du paiement à la livraison en région (migration 36)', to_regprocedure('public.orders_cod_region_guard()') is not null
   union all select '30 produits en vente ou plus', (select count(*) from public.products where is_active) >= 30;
   ```
3. Vérifiez votre compte admin (votre e-mail doit apparaître) :
   ```sql
   select u.email from public.admins a join auth.users u on u.id = a.user_id;
   ```
   Votre ligne doit afficher `owner`. Sinon, refaites l'étape 3 ci-dessus.

### B. Application

4. Dans `.env.local`, les trois clés Supabase sont remplies (dont `SUPABASE_SERVICE_ROLE_KEY` : sans elle, demandes de réparation, codes promo, limites anti-robots et suppression de compte ne fonctionnent pas). Arrêtez puis relancez `npm run dev` : le site relit alors la base au lieu du catalogue de secours.
5. Ouvrez `/boutique` : 30 produits. Dans **Admin → Produits**, changez le prix du casque P47 (2 500 → 2 600), enregistrez, rechargez la fiche produit sur le site : le nouveau prix s'affiche. Remettez 2 500.

### B bis. Comptes clients (sur un téléphone, en navigation privée)

5 a. Ajoutez un produit au panier, touchez **Commander** sans être connecté : vous arrivez sur **Connexion** (« Connectez-vous pour valider votre commande : votre panier est gardé »).
5 b. **Créer un compte** avec une adresse e-mail à vous (nom, téléphone, mot de passe de 8 caractères, case CGV) : message « Presque fini ! Ouvrez le lien… ». Dans l'e-mail reçu (sujet « Confirmez votre adresse e-mail »), touchez le lien : vous revenez **directement à la commande, panier intact**, formulaire pré-rempli (nom, téléphone).
5 c. Sans confirmer l'e-mail, essayez de vous connecter avec un autre compte créé à l'instant : « Confirmez d'abord votre adresse e-mail », avec **Renvoyer l'e-mail de confirmation**.
5 d. Déconnexion (**Compte → Se déconnecter**), puis **Continuer avec Google** : choix du compte Google, puis page **Bienvenue** qui demande le téléphone et les CGV ; ensuite **Mon compte**.
5 e. Déconnexion, onglet **Lien par e-mail** : un lien de connexion arrive ; il connecte sans mot de passe.
5 f. **Mot de passe oublié** : le lien reçu ouvre **Nouveau mot de passe** ; connectez-vous ensuite avec le nouveau.
5 g. Sécurité de l'admin : connecté avec ce **compte client**, ouvrez `/admin` : retour à la page de connexion de l'admin ; saisissez les identifiants du compte client sur `/admin/login` : « Ce compte n'est pas autorisé à accéder à l'administration ».
5 h. Redirection : ouvrez `/compte/connexion?next=https://exemple.com` puis connectez-vous : vous arrivez sur **Mon compte**, jamais sur un autre site.
5 i. Onze mots de passe faux de suite sur la même adresse : « Trop d'essais depuis cet appareil. Réessayez dans une heure. »

### C. Commande

Connecté avec le compte client de l'étape 5 b (une commande exige désormais un compte).

6. Sur le site (de préférence sur un téléphone) : ajoutez le **Casque Bluetooth Super Bass** et la **Montre connectée Yesido IO22** au panier → **Commander** → zone **Région de Kayes**, votre propre numéro → **Valider la commande**. Attendu : écran « Commande CMD-… enregistrée », livraison **offerte** (grâce au casque), total 35 000 FCFA, message WhatsApp contenant le numéro CMD-….
7. Dans **Admin → Commandes** : la commande est en tête, statut « Nouvelle ». Ouvrez-la et vérifiez articles, totaux, zone, adresse.
8. Cliquez **Confirmer la commande** : l'historique affiche « Nouvelle → Confirmée » avec **votre e-mail**. Cliquez **WhatsApp** : le message parle de confirmation.
9. Cliquez **Bon de livraison** : logo bleu sur fond blanc, impression A4 lisible. Revenez à la liste, **Export CSV** : le fichier s'ouvre dans Excel avec la commande.
10. Notez le stock de la montre dans **Admin → Produits**, puis **Annulez** la commande : le stock de la montre remonte de 1, l'historique affiche « → Annulée ».

### D. Demande de réparation

11. Sur `/reparation`, formulaire **Demander un devis** : votre nom, votre numéro, « Tecno Spark 20 », « Écran cassé ». Attendez quelques secondes avant d'envoyer. Attendu : « Demande REP-… enregistrée » et message WhatsApp avec ce numéro.
12. Envoyez trois autres demandes avec le **même numéro** : la quatrième de l'heure doit être refusée (« Vous avez déjà envoyé plusieurs demandes… »).
13. **Admin → Réparations** : ouvrez la première demande, saisissez un devis de 25 000, une note interne, **Enregistrer**, puis **Devis envoyé**. Le bouton **WhatsApp** propose un message avec « 25 000 FCFA » ; la note interne n'y figure pas.

### E. Tableau de bord

14. **Admin → Tableau de bord** : « Réparations à traiter » compte les demandes encore « Nouvelle », « Dernières commandes » et « Dernières demandes » affichent vos essais, la commande annulée n'est pas comptée dans le chiffre d'affaires du jour.

### F. Gestion des produits (sur le téléphone)

15. **Admin → Produits** : chaque produit est une carte avec prix, stock et interrupteur « En vente ». Touchez le prix de la loupe d'écran, tapez 7500, ✓ : un message « Prix : 7 500 FCFA » apparaît avec **Annuler** ; touchez **Annuler**, le prix revient à 7 000.
16. Sur la même carte, **+** puis **−** sur le stock, puis l'interrupteur → « Masqué » : la loupe disparaît de `/boutique` (rechargez). Remettez-la **En vente**. L'étoile la met en avant sur l'accueil (retirez-la ensuite).
17. Cochez deux produits → barre du bas **Remise %…** → 10 % sans dates → **Appliquer** : leur carte affiche « Promo −10 % » et la boutique montre l'ancien prix barré. Recochez-les → **Remise %…** → **Arrêter les promos**.
18. Bouton **+ Ajouter un produit** : touchez **Ajouter** sans rien remplir, le message liste ce qui manque (photo, nom, catégorie, prix). Ajoutez une photo (appareil photo ou galerie), un nom « Test », une catégorie, un prix de 1 000 ; quittez la page sans enregistrer puis revenez : le brouillon est proposé (« Reprendre »). Enregistrez avec **Masqué** coché.
19. Dans la liste, sur la carte « Test », bouton **Dupliquer** (deux carrés) : une copie « Test (copie) » masquée s'ouvre. Sur chacune : **Retirer ce produit du site** → cochez la confirmation → **Supprimer définitivement**.
20. Ouvrez le **Casque Bluetooth Super Bass** : **Prix promo** 8 000 → **Enregistrer** : la boutique affiche 8 000 et 10 000 barré, « −20 % ». Mettez une **date de fin** d'hier et enregistrez : la boutique revient à 10 000 sans prix barré. Videz le prix promo et enregistrez.

### F bis. Catégories

20 a. **Admin → Catégories** : glissez la poignée ⠿ de « Gadgets » tout en haut, rechargez : l'ordre est gardé, et le menu de `/boutique` suit le même ordre. Remettez-la à sa place.
20 b. Interrupteur de « Gadgets » → **Masquée** : sur `/boutique`, la catégorie et la loupe d'écran disparaissent (rechargez) ; dans l'admin, la loupe reste visible, catégorie « Gadgets (masquée) ». Touchez **Annuler** dans le message (ou remettez l'interrupteur) : tout revient.
20 c. Corbeille de « Smartphones » : une fenêtre explique qu'elle contient des produits, avec **Voir ses produits** et **Masquer la catégorie** ; rien n'est supprimé.
20 d. **Nouvelle catégorie** « Test », **Créer la catégorie**, puis sa corbeille → **Supprimer** : elle disparaît.

### F ter. Promotions et codes promo

20 e. **Admin → Plus → Promotions → Nouvelle promotion** : « Test catégorie », 10 %, **Une catégorie** → Écouteurs et casques, sans dates → **Créer**. Sur `/boutique` (rechargez), les écouteurs et casques affichent le prix remisé et l'ancien prix barré. Désactivez-la avec l'interrupteur : les prix reviennent.
20 f. **Nouveau code** : `TEST10`, 10 %, achat minimum 20 000, 2 utilisations → **Créer le code**.
20 g. Sur le site, panier avec la **Montre connectée Yesido IO22** (25 000) → « Vous avez un code promo ? » → `test10` → **Appliquer** : −2 500 FCFA. Validez la commande (retrait en magasin) : écran à 22 500 FCFA, message WhatsApp avec la ligne « Code promo TEST10 ». Dans **Admin → Commandes**, la fiche et le bon de livraison montrent la remise.
20 h. Passez une 2e commande avec `TEST10`, puis essayez une 3e : « Ce code a déjà été utilisé le nombre de fois prévu ». Annulez une des deux commandes dans l'admin : le code redevient utilisable (« 1 utilisation sur 2 » dans Promotions).
20 i bis. Dans le panier, tapez 10 codes inventés (`FAUX1`, `FAUX2`…) : au 11e essai, « Trop d'essais de codes promo. Réessayez dans une heure. » Un vrai code est alors refusé aussi pendant une heure, depuis ce téléphone seulement.
20 i. Avec seulement un article à moins de 20 000 FCFA dans le panier, le code affiche « Encore … FCFA d'articles pour profiter de ce code » et n'est pas déduit. Supprimez ensuite la promotion et le code de test.

### F quater. Stock

20 j. **Admin → Plus → Stock** : réglez l'alerte « stock faible » à 5 → **Enregistrer** : le filtre « Stock faible » et le tableau de bord comptent les produits à 5 ou moins. Remettez 3.
20 k. Sur la ligne de la loupe d'écran, **+** deux fois, motif « Arrivage », **Enregistrer** : message « Stock : 10 → 12 » avec **Annuler**. Onglet **Historique** : « +2 Ajustement », votre e-mail, « « Arrivage » ». Touchez **Annuler** : une ligne « −2 » s'ajoute.
20 l. Après une commande sur le site (étape C), l'historique montre « Vente » (Commande en ligne) ; après son annulation dans l'admin, « Commande annulée » avec votre e-mail.

### F quinquies. Clients

20 m. **Admin → Plus → Clients (numéros)** : votre numéro de test apparaît avec ses commandes (hors annulées), le total dépensé et ses demandes de réparation. Tapez les 4 derniers chiffres de votre numéro dans la recherche : seul votre client reste. Touchez « N commandes » : la liste des commandes s'ouvre filtrée sur ce numéro. Le bouton **WhatsApp** ouvre une conversation « Bonjour … ».

### F sexies. Paramètres et équipe

20 n. **Admin → Plus → Paramètres → Boutique** : changez les horaires (ex. « Lundi – Samedi », « 8h – 20h »), **Enregistrer**. Le pied de page et la page Contact du site affichent les nouveaux horaires (rechargez). Remettez les vrais horaires. Collez le lien « Partager » de Google Maps de la boutique : le bouton **Itinéraire** l'ouvre.
20 o. **Bandeau** : interrupteur **Affiché**, message « Test bandeau », lien `/boutique`, **Enregistrer** : la ligne dorée apparaît en haut de toutes les pages et mène à la boutique. Masquez-la ensuite.
20 p. **Équipe** : e-mail d'un second compte (le vôtre en `+vendeur`, ex. `vous+vendeur@gmail.com`), rôle **Vendeur**, **Créer son accès** : un mot de passe provisoire s'affiche avec **Envoyer par WhatsApp**. Dans une fenêtre de navigation privée, connectez-vous avec ce compte : seuls **Commandes**, **Réparations** et **Stock** apparaissent ; `/admin/produits` ou `/admin/parametres` renvoient vers les commandes. **Mon compte** permet de changer le mot de passe.
20 q. Avec le vendeur, faites avancer une commande (ex. Confirmée) : l'historique de la commande affiche l'e-mail du vendeur. Revenez au compte propriétaire, passez-le en **Gérant** puis **Retirer** : il ne peut plus ouvrir l'admin.

### F octies. Comptes clients dans l'admin

20 u. **Admin → Plus → Comptes clients** (propriétaire et gérant ; un vendeur ne voit pas cette entrée et `/admin/comptes-clients` le renvoie aux commandes) : le compte de l'étape 5 b apparaît avec nom, e-mail, téléphone, « E-mail » ou « Google », « Confirmé », date d'inscription, dernière connexion, commandes et total. Vos comptes d'équipe n'y figurent jamais. À 360 px : des cartes ; sur ordinateur : un tableau.
20 u2. Recherche (une partie du nom, de l'e-mail ou les 4 derniers chiffres du téléphone), filtres **Inscription**, **E-mail**, **Statut**, **Commandes** et tri : la liste et le total suivent ; au-delà de 25 comptes, **Suivants →**. **Exporter (CSV)** télécharge un fichier lisible dans Excel avec les mêmes filtres.
20 u3. Ouvrez la fiche : informations, adresses enregistrées, commandes, réparations (y compris celles demandées avec le même numéro avant l'inscription), avis, boutons **WhatsApp** et **Appeler**.
20 u4. **Suspendre le compte** (motif « Test ») → confirmez : bandeau « Compte suspendu » ; côté client, la connexion affiche « Ce compte est suspendu… » et une commande en cours de saisie est refusée. **Réactiver le compte** : le client se reconnecte normalement.
20 u5. Propriétaire seulement : **Supprimer définitivement** est refusé tant qu'une commande du client est en cours ; ensuite, tapez SUPPRIMER : retour à la liste, le compte a disparu, ses commandes restent sans compte rattaché.
20 u6. **Plus → Journal d'activité** : « a consulté le compte de … », « a exporté les comptes clients (N comptes) », « a suspendu… », « a réactivé… », « a supprimé le compte de « A*** (a***@…) » ».
20 u7. **Tableau de bord** : ligne « Nouveaux comptes clients : aujourd'hui · cette semaine · ce mois-ci ».
20 v. Ouvrez une commande passée avec ce compte : la fiche affiche **Compte client** avec son e-mail.
20 w. Côté client, **Mon compte** : la commande est listée ; touchez-la : articles, total et **Suivi** (Reçue → Confirmée…) sans aucun e-mail de l'équipe. Une demande de réparation envoyée connecté apparaît dans **Mes réparations**, sans les notes internes.
20 x. **Mon compte → Supprimer mon compte** avec une commande en cours : refusé. Après livraison (ou annulation) : tapez SUPPRIMER → retour à l'accueil, connexion impossible avec ce compte ; dans l'admin, la commande existe toujours, sans compte rattaché.

### F nonies. Avis produits

20 y. Sur un téléphone, connecté avec le compte client de l'étape 5 b : fiche de la **Montre connectée Yesido IO22** → section **Avis clients** → **Donner mon avis**. Touchez **Publier** sans rien remplir : « Choisissez une note… », « Écrivez au moins 10 caractères », « Dites-nous si vous recommandez… ». Remplissez : 4 étoiles, titre « Test avis », un texte de 20 caractères contenant `<b>gras</b>`, **Oui**, une photo prise au téléphone → **Publier mon avis** : « Merci ! Votre avis sera publié après une rapide relecture… ».
20 z. Sur la fiche (rechargez), l'avis n'apparaît **pas** encore ; **Mon compte → Mes avis** l'affiche « En attente de relecture ».
20 aa. **Admin → Tableau de bord** : bandeau « 1 avis client à valider ». **Admin → Plus → Avis clients**, onglet **Avis produits** : l'avis est là (le texte ne contient plus `<b>`), avec la photo. **Répondre** « Merci ! » puis **Publier**. L'onglet **Témoignages** montre toujours vos témoignages habituels.
20 ab. Fiche produit (rechargez) : moyenne 4,0, « 1 avis · 100 % recommandent », l'avis avec la réponse de la boutique ; la carte de la montre sur `/boutique` et l'accueil affiche ★ 4,0 (1). Code source de la page (ou https://search.google.com/test/rich-results une fois en ligne) : bloc `application/ld+json` avec `AggregateRating`.
20 ac. **Achat vérifié** : livrez (statut **Livrée**) une commande de ce compte contenant la montre, puis modifiez l'avis (4 → 5 étoiles) : il repasse « En attente » ; publiez-le : le badge **Achat vérifié** apparaît. Sur la commande livrée, le bouton **Demander un avis** ouvre WhatsApp avec un lien par produit.
20 ad. Refus : modifiez encore l'avis, puis dans l'admin **Refuser** avec le motif « Test de refus » : la fiche ne montre plus l'avis ; **Mon compte** affiche « Refusé » et le motif. Un autre visiteur (navigation privée) ne voit jamais un avis en attente ou refusé.
20 ae. Signalement : publiez l'avis, puis depuis trois appareils (ou réseaux) différents, **Signaler un abus** : au troisième, l'avis disparaît de la fiche et revient « À valider » (« Signalé 3 fois »).

### F decies. Carnet d'adresses

20 af. **Mon compte → Mes adresses de livraison → Ajouter une adresse** : nom « Maison », destinataire, téléphone, zone **Bamako – Commune I**, quartier, « Rue 45, porte 12, derrière la pharmacie », consignes « Appeler en arrivant », **Partager ma position** (autorisez) → « Position partagée », **Vérifier sur la carte** ouvre Google Maps au bon endroit → **Ajouter l'adresse** : elle est « Par défaut ».
20 ag. Ajoutez « Bureau » (autre zone) sans position, puis **Mettre par défaut** : « Maison » perd le badge.
20 ah. Panier → **Commander** : le bloc **Livrer à** propose Maison, Bureau et Nouvelle adresse. Touchez **Maison** : nom, téléphone, zone, quartier, adresse et consignes se remplissent, les frais de livraison suivent la zone. Validez.
20 ai. **Admin → Commandes**, ouvrez cette commande : adresse complète, **Consignes pour le livreur**, bouton **Ouvrir dans Maps** (position de l'étape 20 af), bouton WhatsApp habituel ; le message WhatsApp du client contient aussi les consignes et la position.
20 aj. Dans **Mon compte**, modifiez l'adresse « Maison » (autre rue), puis supprimez-la : la commande de l'étape 20 ah garde l'ancienne adresse et ses consignes (rouvrez-la dans l'admin).
20 ak. Nouvelle commande avec **Nouvelle adresse** et la case **Enregistrer cette adresse dans mon carnet** cochée (nom « Chez maman ») : l'adresse apparaît ensuite dans le carnet.
20 al. Non-régression : avec un compte **sans** adresse ni avis (créez-en un), commandez comme avant : pas de bloc « Livrer à », formulaire pré-rempli par le profil, frais selon la zone, commande enregistrée.

### F undecies. Double authentification de l'admin

20 am. Déconnectez-vous de l'admin, reconnectez-vous : après le mot de passe, l'écran **Code de connexion** (étape 2 sur 2). Un code faux affiche « Code incorrect… ». Le bon code ouvre le tableau de bord. Dans un autre onglet, `/admin/produits` sans avoir tapé le code renvoie au code.
20 an. Cinq codes faux de suite : « Trop d'essais : accès bloqué jusqu'à HH:MM » ; même le bon code est refusé pendant 15 minutes (et un autre appareil déjà connecté perd l'accès pendant ce temps).
20 ao. **Mon compte → Double authentification → Ajouter un appareil** : scannez avec un second téléphone (ou une tablette), tapez son code : il apparaît dans la liste. Déconnectez-vous et reconnectez-vous avec un code de ce second appareil : accepté. **Retirer** un appareil demande un nouveau code ; le dernier ne peut pas être retiré.
20 ap. **Paramètres → Équipe** : chaque membre affiche « Double authentification activée (N appareils) » ou « à activer ». Un nouveau vendeur se connecte : l'écran **Protégez votre accès** (QR code) s'impose avant tout. **Réinitialiser** (sur un vendeur qui a activé) demande votre code : il est déconnecté et refait l'activation à sa prochaine connexion.
20 aq. Secours depuis le serveur : `node scripts/reinitialiser-double-auth.mjs vendeur@…` (retapez l'e-mail) → « réinitialisée » ; **Journal d'activité** : « serveur a réinitialisé la double authentification de… ».
20 ar. **Journal d'activité** : chaque connexion réussie (« a ouvert une session (code à 6 chiffres) »), appareils ajoutés ou retirés, réinitialisations.

### F duodecies. Session admin de 12 heures

20 as. **Mon compte → Session** : « Connecté depuis » et « Fin de la session » (12 heures après le mot de passe). Aucune activité ne prolonge cette heure.
20 at. Pour tester sans attendre 12 heures, dans **SQL Editor** (remplacez l'e-mail) : `update auth.sessions set created_at = now() - interval '11 hours 50 minutes' where user_id = (select id from auth.users where email = 'vous@exemple.com');` Rechargez l'admin : bandeau « Votre session se termine à HH:MM ». Ouvrez un produit, modifiez son nom sans enregistrer, attendez l'heure affichée : retour à la connexion avec « Votre session de 12 heures est terminée… ». Reconnectez-vous (mot de passe + code), rouvrez le produit : « Restaurer le brouillon » remet votre saisie.
20 au. Même requête avec `'12 hours 5 minutes'`, puis touchez n'importe quel bouton de l'admin : retour immédiat à la connexion, rien n'est enregistré (la base refuse aussi les appels directs).
20 av. **Déconnecter tous mes appareils** (connecté sur deux navigateurs) : le second perd l'accès à sa prochaine action (« Session fermée sur tous vos appareils »). **Me déconnecter** ne ferme que l'appareil utilisé.
20 aw. Actions très sensibles : **Supprimer définitivement** un compte client, **Exporter (CSV)** les comptes, changer un **rôle** ou **créer un accès** dans Équipe, **Réinitialiser** une double authentification, retirer un appareil : chacune demande un **nouveau code** ; un code faux est refusé (et compte dans les 5 essais).
20 ax. Côté client : une session client reste ouverte comme avant (pas de limite de 12 heures, pas de code).
20 ay. Cookies (outils du navigateur → Application → Cookies) : les cookies `sb-…` sont **HttpOnly**, **Secure** (en ligne) et **SameSite Lax** ; dans la console, `document.cookie` ne les montre pas. L'envoi de photos (produit, catégorie, avis client) fonctionne comme avant.

### F septies. Aide et journal

20 r. Sur le téléphone, la barre du bas affiche **Accueil, Commandes, Produits, Réparations, Plus** ; **Plus** commence par **+ Ajouter un produit** et se termine par **Guide rapide** (6 étapes illustrées). Sur la fiche d'un produit, touchez les **?** : une explication s'affiche.
20 s. Ouvrez une commande, touchez **Confirmer la commande** puis **Annuler** dans le message : elle revient à « Nouvelle ». Même geste sur une réparation.
20 t. **Plus → Journal d'activité** (propriétaire) : vos essais des étapes précédentes apparaissent, avec l'auteur et l'avant → après (ex. « prix : 7 000 FCFA → 7 500 FCFA »). Connecté en vendeur, cette page n'est pas proposée.

### G. Sécurité (depuis un ordinateur, PowerShell)

21. Remplacez `<URL>` par `NEXT_PUBLIC_SUPABASE_URL` et `<CLE_PUBLIQUE>` par `NEXT_PUBLIC_SUPABASE_ANON_KEY` (jamais la clé secrète) :
    ```powershell
    curl.exe -s "<URL>/rest/v1/orders?select=*" -H "apikey: <CLE_PUBLIQUE>"
    curl.exe -s "<URL>/rest/v1/repair_requests?select=*" -H "apikey: <CLE_PUBLIQUE>"
    curl.exe -s "<URL>/rest/v1/promo_codes?select=*" -H "apikey: <CLE_PUBLIQUE>"
    curl.exe -s "<URL>/rest/v1/stock_movements?select=*" -H "apikey: <CLE_PUBLIQUE>"
    curl.exe -s "<URL>/rest/v1/activity_log?select=*" -H "apikey: <CLE_PUBLIQUE>"
    curl.exe -s "<URL>/rest/v1/promo_code_attempts?select=*" -H "apikey: <CLE_PUBLIQUE>"
    curl.exe -s "<URL>/rest/v1/profiles?select=*" -H "apikey: <CLE_PUBLIQUE>"
    curl.exe -s "<URL>/rest/v1/customer_addresses?select=*" -H "apikey: <CLE_PUBLIQUE>"
    curl.exe -s "<URL>/rest/v1/product_reviews?select=user_id" -H "apikey: <CLE_PUBLIQUE>"
    curl.exe -s -X POST "<URL>/rest/v1/product_reviews" -H "apikey: <CLE_PUBLIQUE>" -H "Content-Type: application/json" -d "{\"product_id\":\"00000000-0000-0000-0000-000000000000\",\"rating\":5,\"body\":\"Avis anonyme de test\"}"
    curl.exe -s -X POST "<URL>/rest/v1/rpc/place_order" -H "apikey: <CLE_PUBLIQUE>" -H "Content-Type: application/json" -d "{\"p_customer\":{},\"p_items\":[],\"p_delivery\":\"pickup\",\"p_payment\":\"cod\"}"
    curl.exe -s -X POST "<URL>/rest/v1/rpc/admin_customer_accounts_list" -H "apikey: <CLE_PUBLIQUE>" -H "Content-Type: application/json" -d "{}"
    curl.exe -s -X POST "<URL>/rest/v1/rpc/admin_customer_account_detail" -H "apikey: <CLE_PUBLIQUE>" -H "Content-Type: application/json" -d "{\"p_user\":\"00000000-0000-0000-0000-000000000000\"}"
    curl.exe -s -X POST "<URL>/rest/v1/rpc/admin_customer_accounts_export" -H "apikey: <CLE_PUBLIQUE>" -H "Content-Type: application/json" -d "{}"
    curl.exe -s -X POST "<URL>/rest/v1/rpc/customer_accounts_query" -H "apikey: <CLE_PUBLIQUE>" -H "Content-Type: application/json" -d "{}"
    curl.exe -s -X POST "<URL>/rest/v1/rpc/create_repair_request" -H "apikey: <CLE_PUBLIQUE>" -H "Content-Type: application/json" -d "{\"p_request\":{\"name\":\"Test\",\"phone\":\"76000000\",\"device\":\"X1\",\"issue\":\"test\"}}"
    ```
    Attendu pour les seize : une erreur « permission denied » (code 42501), **jamais** de données. (Les quatre lignes `admin_customer_*` / `customer_accounts_query` : aucune donnée de comptes clients n'est lisible avec la clé publique.)
    En-têtes de sécurité du site (une fois en ligne) :
    ```powershell
    curl.exe -sI "<DOMAINE>/" | findstr /i "content-security strict-transport x-frame referrer permissions"
    ```
    Attendu : les cinq lignes. Vérifiez aussi sur https://securityheaders.com (note A attendue ; « unsafe-inline » est un choix assumé, voir `next.config.ts`).
    Limite de commandes : avec un compte de test, passez **6 commandes en moins d'une heure** (retrait en magasin, un petit article) : la 6ᵉ affiche « Vous avez passé plusieurs commandes en peu de temps… » et le stock ne bouge pas. Annulez ensuite ces commandes dans l'admin (le stock revient).
    **Client connecté et admin sans code (mot de passe seul)** : récupérez d'abord un jeton de connexion par mot de passe (cette adresse ne demande pas le code à 6 chiffres : le jeton reste au niveau « aal1 »), puis appelez les fonctions des comptes clients avec ce jeton. Faites-le une fois avec un **compte client**, une fois avec **votre compte admin** :
    ```powershell
    $r = curl.exe -s -X POST "<URL>/auth/v1/token?grant_type=password" -H "apikey: <CLE_PUBLIQUE>" -H "Content-Type: application/json" -d "{\"email\":\"<EMAIL>\",\"password\":\"<MOT_DE_PASSE>\"}" | ConvertFrom-Json
    $T = $r.access_token
    curl.exe -s -X POST "<URL>/rest/v1/rpc/admin_customer_accounts_list" -H "apikey: <CLE_PUBLIQUE>" -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d "{}"
    curl.exe -s -X POST "<URL>/rest/v1/rpc/admin_customer_account_detail" -H "apikey: <CLE_PUBLIQUE>" -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d "{\"p_user\":\"00000000-0000-0000-0000-000000000000\"}"
    curl.exe -s -X POST "<URL>/rest/v1/rpc/admin_customer_accounts_export" -H "apikey: <CLE_PUBLIQUE>" -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d "{}"
    curl.exe -s -X POST "<URL>/rest/v1/rpc/admin_new_accounts_stats" -H "apikey: <CLE_PUBLIQUE>" -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d "{}"
    curl.exe -s -X POST "<URL>/rest/v1/rpc/customer_accounts_query" -H "apikey: <CLE_PUBLIQUE>" -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d "{}"
    curl.exe -s "<URL>/rest/v1/orders?select=number" -H "apikey: <CLE_PUBLIQUE>" -H "Authorization: Bearer $T"
    curl.exe -s -X POST "<URL>/rest/v1/rpc/staff_gate" -H "apikey: <CLE_PUBLIQUE>" -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d "{}"
    ```
    Attendu, pour le client comme pour l'admin sans code : « permission denied » (code 42501) sur les cinq premières lignes ; `[]` pour les commandes avec le compte admin (aucune ligne : la RLS exige le code), seulement ses propres commandes pour le client ; `staff_gate` répond `"aal": "aal1"` et `"ok": false` pour l'admin, `{"member": false}` pour le client.
    Et sans erreur, mais sans aucun avis en attente ni refusé (seulement les avis publiés, sans identifiant de client) :
    ```powershell
    curl.exe -s "<URL>/rest/v1/product_reviews?select=rating,title,status" -H "apikey: <CLE_PUBLIQUE>"
    ```

### H. Nettoyage des essais

22. Une fois la recette terminée, supprimez les essais (commandes **annulées d'abord** dans l'admin, pour remettre le stock) :
    ```sql
    delete from public.orders where status = 'annulee' and phone = '<VOTRE NUMÉRO À 8 CHIFFRES>';
    delete from public.repair_requests where phone = '<VOTRE NUMÉRO À 8 CHIFFRES>';
    -- Avis, signalements et carnet d'adresses des comptes de test
    delete from public.product_reviews where user_id in (select id from auth.users where email in ('<E-MAIL DE TEST 1>', '<E-MAIL DE TEST 2>'));
    delete from public.customer_addresses where user_id in (select id from auth.users where email in ('<E-MAIL DE TEST 1>', '<E-MAIL DE TEST 2>'));
    -- Compteurs anti-robots (connexions, inscriptions, e-mails, signalements, codes promo)
    delete from public.rate_limit_hits;
    delete from public.promo_code_attempts;
    ```
    Les photos d'avis de test restent dans **Storage → catalog → reviews/** : supprimez le dossier du compte de test. Pour retirer un compte de test : **Authentication → Users → … → Delete user** (son profil, ses adresses et ses avis partent avec lui ; ses commandes restent, détachées).
    Les numéros CMD-… et REP-… continuent ensuite à partir du dernier utilisé : c'est normal.
