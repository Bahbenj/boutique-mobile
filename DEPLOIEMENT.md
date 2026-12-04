# Mettre Mobile Empire en ligne

Deux façons, au choix :

- **A. Vercel** : le plus simple, rien à administrer, mises à jour automatiques à chaque `git push`. Recommandé.
- **B. Serveur privé Linux** (VPS) : Node.js, PM2 et Caddy (ou Nginx), HTTPS automatique, mise à jour par `git pull`.

Dans les deux cas, la base de données reste chez **Supabase** (rien à installer pour elle).

---

## 0. Avant de commencer (dans les deux cas)

1. **Supabase prêt** : `supabase/all-in-one.sql` **entier** collé dans **SQL Editor → Run** (toutes les migrations, jusqu'à la dernière), compte propriétaire créé, et **Authentication → Multi-Factor → TOTP sur Enabled** (sans lui, plus personne n'entre dans l'admin : le code à 6 chiffres y est obligatoire). Voir `supabase/README.md`, sections 2, 3 et 6 bis (point 13 bis). À la première connexion à `/admin`, le propriétaire scanne le QR code puis ajoute un second appareil dans **Mon compte**.
2. **Nom de domaine** acheté (ex. `mobile-empire.ml`), avec accès à sa zone DNS.
3. **Les valeurs des variables** sous la main :

| Variable | Valeur | Où la trouver |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<REF>.supabase.co` | Supabase → Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | clé `anon` / `publishable` | Supabase → Project Settings → API Keys |
| `SUPABASE_SERVICE_ROLE_KEY` | clé `service_role` / `secret` (**secrète**) | même page, « Reveal » puis bouton « Copier » |
| `NEXT_PUBLIC_SITE_URL` | `https://www.mobile-empire.ml` (sans `/` final) | votre domaine |
| `NEXT_PUBLIC_ALLOW_INDEXING` | `1` **au lancement seulement** (absente : Google n'indexe pas) | — |
| `NEXT_PUBLIC_DEMO_BANNER` | `1` pour une démo, sinon absente | — |
| `NEXT_PUBLIC_META_PIXEL_ID` | facultatif | Meta Events Manager |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | clé du site Turnstile (anti-robot), conseillé au lancement | Cloudflare → Turnstile → le widget → *Site Key* |
| `TURNSTILE_SECRET_KEY` | clé secrète Turnstile (**secrète**, cochez *Sensitive* sur Vercel) | même page, *Secret Key* |
| `GOOGLE_AUTH_ENABLED` | `1` pour afficher « Continuer avec Google » aux **clients** (absente : bouton masqué) ; lue à chaque requête, sans reconstruire | section « Connexion avec Google » ci-dessous |

**Turnstile** (case « Je ne suis pas un robot » sur l'inscription, la connexion client et admin, le lien par e-mail, la commande et la demande de réparation) : compte Cloudflare gratuit → **Turnstile → Add widget** → nom « Mobile Empire », domaines : le vôtre (`mobile-empire.ml`, sans `www` : couvre aussi les sous-domaines) et `localhost` pour les essais, mode **Managed**. Les deux clés sont nécessaires ; si l'une manque, Turnstile est désactivé (aucune case, aucune vérification). Le site n'a pas besoin d'être chez Cloudflare (DNS ou hébergement) pour l'utiliser.

Les variables `NEXT_PUBLIC_…` sont intégrées **au moment de la construction** : après un changement, il faut reconstruire (Vercel : *Redeploy* ; serveur : `deploy/mise-a-jour.sh`).

### Connexion avec Google (clients seulement)

Le bouton « Continuer avec Google » de `/compte/connexion` et `/compte/inscription` n'apparaît que si **`GOOGLE_AUTH_ENABLED=1`**. Au clic, le site vérifie aussi que Google est activé dans Supabase ; sinon le client lit « La connexion avec Google n'est pas disponible pour le moment » (jamais une page d'erreur). **L'admin ne se connecte jamais avec Google** : un compte de l'équipe qui passe par Google est aussitôt déconnecté (« Ce compte ne peut pas se connecter avec Google ») ; l'admin reste e-mail, mot de passe et code à 6 chiffres.

Réglages, une fois (détail : `supabase/README.md`, section 6 bis b et c) :

1. **Google Cloud → Google Auth Platform → Clients → (client Web)** :
   - **Authorized JavaScript origins** : `https://www.<domaine>` (et `http://localhost:3000` pour les essais) ;
   - **Authorized redirect URIs** (URI de callback) : **`https://<REF>.supabase.co/auth/v1/callback`** : c'est Supabase qui reçoit la réponse de Google, jamais le site directement.
2. **Supabase → Authentication → Sign In / Providers → Google** : activé, *Client ID* et *Client secret* du client Web ci-dessus.
3. **Supabase → Authentication → URL Configuration** : *Site URL* `https://www.<domaine>` ; **Redirect URLs** : `https://www.<domaine>/compte/confirmer**` (et `http://localhost:3000/compte/confirmer**`). Le site renvoie vers `/compte/confirmer?next=…` (par exemple `next=/commande` : retour à la commande) ; sans cette ligne, Supabase renvoie vers la *Site URL* et la connexion échoue.
4. **`NEXT_PUBLIC_SITE_URL`** = `https://www.<domaine>` : adresse de retour donnée à Google (sinon, l'adresse de la requête).
5. **Écran de consentement en production** : Google Auth Platform → **Audience** → **Publish app** (statut *In production*). Tant qu'il est en *Testing*, seuls les « test users » listés peuvent se connecter, et Google affiche un avertissement. Avec seulement `openid`, `email` et `profile`, aucune validation de Google n'est demandée.
6. `GOOGLE_AUTH_ENABLED=1` (Vercel : *Environment Variables* puis *Redeploy* ; serveur : `.env.production` puis `deploy/mise-a-jour.sh --redemarrer`).

Vérification : en navigation privée, `/compte/connexion?next=/commande` → **Continuer avec Google** → choix du compte → page « Bienvenue » (téléphone, CGV) la première fois → retour à la commande. Messages prévus : connexion annulée, Google indisponible, e-mail déjà inscrit avec un mot de passe, compte suspendu.

---

## A. Vercel

1. https://vercel.com → **Add New → Project** → importez le dépôt GitHub. Framework : **Next.js** (détecté), rien d'autre à changer.
2. **Environment Variables** : ajoutez les variables du tableau (cochez **Sensitive** pour `SUPABASE_SERVICE_ROLE_KEY`). Environnement : **Production** (et **Preview** si vous voulez des aperçus fonctionnels).
3. **Deploy**. Une fois terminé : **Settings → Functions → Function Region** : choisissez la région la plus proche de votre projet Supabase (Supabase → Project Settings → General → Region ; ex. `eu-west-3` Paris → `cdg1`). Redéployez.
4. **Settings → Domains** : ajoutez `www.mobile-empire.ml` et `mobile-empire.ml` (redirigé vers `www`) ; créez chez votre registraire les enregistrements DNS que Vercel affiche. HTTPS est automatique.
5. **Supabase → Authentication → URL Configuration** : *Site URL* = `https://www.mobile-empire.ml` ; *Redirect URLs* : ajoutez `https://www.mobile-empire.ml/compte/confirmer**`. **Google Cloud** : ajoutez le domaine dans *Authorized JavaScript origins* (voir `supabase/README.md`, section 6 bis).
6. **Vérifiez** (section C ci-dessous).

**Mises à jour** : `git push` sur `main` → Vercel reconstruit et met en ligne tout seul (2 à 3 minutes). **Retour arrière** : Vercel → **Deployments** → la version précédente → **⋯ → Instant Rollback**.

---

## B. Serveur privé Linux

Testé pour **Ubuntu 24.04 LTS**. Serveur conseillé : 2 processeurs, **2 Go de mémoire** (la construction du site en a besoin), 20 Go de disque. Les commandes se tapent dans un terminal connecté au serveur (`ssh`).

### 1. Le nom de domaine

Chez votre registraire, créez deux enregistrements **A** vers l'adresse IP du serveur : `www.mobile-empire.ml` et `mobile-empire.ml` (et **AAAA** si le serveur a une IPv6). Comptez jusqu'à une heure de propagation.

### 2. Sécuriser le serveur

```bash
sudo apt update && sudo apt -y upgrade
sudo adduser deploy                      # utilisateur dédié au site
sudo usermod -aG sudo deploy
sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw enable
# Mémoire d'appoint (utile pour la construction sur un petit serveur)
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Reconnectez-vous ensuite en `deploy` (`ssh deploy@<IP>`) pour toute la suite.

### 3. Node.js 22 (LTS) et PM2

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt -y install nodejs git
node -v                                   # v22.x attendu
sudo npm install -g pm2
pm2 install pm2-logrotate                 # journaux limités en taille
```

### 4. Récupérer le code

Dépôt privé : créez une **clé de déploiement** en lecture seule.

```bash
ssh-keygen -t ed25519 -C "serveur mobile-empire" -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
```

Copiez la ligne affichée dans GitHub → dépôt → **Settings → Deploy keys → Add deploy key** (sans cocher l'écriture). Puis :

```bash
sudo mkdir -p /srv/mobile-empire/{releases,shared} && sudo chown -R deploy:deploy /srv/mobile-empire
git clone git@github.com:<VOTRE-COMPTE>/<VOTRE-DEPOT>.git /srv/mobile-empire/repo
```

### 5. Les variables (secrets)

```bash
nano /srv/mobile-empire/shared/.env.production
```

Collez les variables du tableau de la section 0, une par ligne (`NOM=valeur`, sans guillemets), enregistrez (Ctrl+O, Entrée, Ctrl+X), puis :

```bash
chmod 600 /srv/mobile-empire/shared/.env.production
```

Ce fichier ne quitte jamais le serveur et n'est jamais dans git.

### 6. Premier déploiement

```bash
bash /srv/mobile-empire/repo/deploy/mise-a-jour.sh
```

Le script construit le site dans `releases/<date>-<commit>`, fait pointer `current` dessus, démarre le site avec PM2 sur `127.0.0.1:3000` (invisible depuis Internet) et vérifie qu'il répond. Puis, pour qu'il redémarre avec le serveur :

```bash
pm2 startup systemd          # affiche une commande « sudo env PATH=… » : copiez-la et exécutez-la
pm2 save
```

### 7. HTTPS : Caddy (recommandé)

Caddy obtient et renouvelle seul le certificat HTTPS.

```bash
sudo apt -y install debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt -y install caddy
```

Dans `deploy/Caddyfile`, remplacez `mobile-empire.ml` par votre domaine (deux endroits), puis :

```bash
sudo cp /srv/mobile-empire/repo/deploy/Caddyfile /etc/caddy/Caddyfile
sudo mkdir -p /var/log/caddy && sudo chown caddy:caddy /var/log/caddy
sudo systemctl reload caddy
```

Ouvrez `https://www.<votre-domaine>` : le cadenas apparaît en moins d'une minute.

**Ou bien Nginx** (si vous le connaissez déjà) : `sudo apt -y install nginx certbot python3-certbot-nginx`, puis suivez les quatre commandes en tête de `deploy/nginx-mobile-empire.conf`. `certbot` installe le certificat et son renouvellement automatique (`sudo certbot renew --dry-run` pour vérifier).

> Les deux modèles **écrasent** l'en-tête `X-Real-IP` avec l'adresse réelle du visiteur : les limites anti-robots (inscription, connexion, codes promo, réparations) s'appuient dessus. Ne pas les retirer.

### 8. Supabase et Google

Comme pour Vercel (section A, étape 5) : *Site URL*, *Redirect URLs* `https://www.<domaine>/compte/confirmer**`, et origine Google (section « Connexion avec Google », en haut de ce guide).

### 9. Mettre à jour le site

Sur votre ordinateur : `git push`. Puis sur le serveur :

```bash
bash /srv/mobile-empire/repo/deploy/mise-a-jour.sh
```

`git pull`, construction dans un nouveau dossier (le site reste en ligne pendant ce temps), bascule (une ou deux secondes de coupure), contrôle, et **retour automatique** à l'ancienne version si la nouvelle ne répond pas. Les 3 dernières versions sont gardées.

**Garde-fous : le cache des pages sur disque.** Next.js garde des pages toutes prêtes dans `.next/server/route-cache`. Une page gardée pendant une maintenance (« Boutique fermée temporairement ») pourrait être resservie par un serveur redémarré, alors que la boutique est rouverte. D'où deux règles, appliquées par `deploy/mise-a-jour.sh` :

1. **Redémarrer toujours après un `npm run build` complet**, jamais seul après une maintenance. Le script refuse de basculer si la construction est incomplète (`.next/BUILD_ID` absent). Ne lancez jamais `pm2 restart mobile-empire` à la main.
2. **Avant `next start`, supprimer `.next/server/route-cache` si le serveur est redémarré sans recompilation.** `mise-a-jour.sh` le fait lors du retour automatique et dans son mode `--redemarrer` (à utiliser à la place de `pm2 restart`) ; `retour-arriere.sh` le fait aussi :

```bash
bash /srv/mobile-empire/repo/deploy/mise-a-jour.sh --redemarrer   # version en ligne, sans reconstruire
```

**Retour arrière manuel** (quelques secondes, sans reconstruire) :

```bash
bash /srv/mobile-empire/repo/deploy/retour-arriere.sh                 # version précédente
ls -1t /srv/mobile-empire/releases                                    # versions disponibles
bash /srv/mobile-empire/repo/deploy/retour-arriere.sh <dossier>       # version choisie
```

Un retour arrière redémarre une version **sans la recompiler** : `retour-arriere.sh` vide lui-même son cache des pages (garde-fou 2 ci-dessus) puis vérifie que le site répond ; `--redemarrer` n'est donc **pas** nécessaire après lui.

Un retour arrière ne touche pas la base : une migration SQL déjà appliquée reste en place. Les migrations ajoutent sans rien retirer, mais une version du site bien plus ancienne qu'une migration peut mal fonctionner avec elle (ex. avant la migration 23, le site commandait sans compte client) : revenez seulement à la version immédiatement précédente.

### 9 bis. Réinitialiser la double authentification (téléphone perdu)

L'administration demande un code à 6 chiffres à chaque connexion. Téléphone perdu ou changé :

1. **Le membre a un second appareil** (Mon compte → Double authentification) : il s'en sert, puis retire l'ancien.
2. **Gérant ou vendeur sans second appareil** : le propriétaire, dans **Paramètres → Équipe → Réinitialiser** (son propre code est demandé). Vérifiez d'abord que c'est bien la personne qui le demande (appel, en personne).
3. **Propriétaire sans second appareil**, ou personne d'autre pour le faire : une personne de confiance lance, **sur le serveur** (ou sur l'ordinateur qui a `.env.local` avec la clé secrète) :

   ```bash
   cd /srv/mobile-empire/repo
   node scripts/reinitialiser-double-auth.mjs proprietaire@exemple.com
   ```

   Retapez l'e-mail pour confirmer. Appareils effacés, sessions fermées, ligne « serveur » au journal d'activité. À la connexion suivante (mot de passe), le QR code d'activation s'affiche. Avec Vercel (pas de serveur) : lancez la même commande sur votre ordinateur, dans le dossier du projet (elle lit `.env.local`).

La session de l'admin dure **12 heures** au plus (sans prolongation), sans option payante de Supabase : la base vérifie l'heure de connexion à chaque action. Le serveur doit donc être à l'heure (NTP, réglé par défaut sur Ubuntu : `timedatectl` doit afficher « System clock synchronized: yes »).

Le script ne touche qu'aux comptes de l'équipe (table `admins`) et n'est jamais appelable depuis le site. Rien de sensible ne reste ouvert avec un téléphone perdu : sans le mot de passe ET le code, aucune donnée de l'admin n'est lisible.

### 10. Surveiller

```bash
pm2 status                       # le site tourne-t-il ?
pm2 logs mobile-empire --lines 100
pm2 monit                        # mémoire et processeur en direct
```

Conseillé : une sonde gratuite (ex. UptimeRobot) sur `https://www.<domaine>/` qui vous prévient par e-mail ou SMS si le site ne répond plus.

> **Une seule instance** de Node (`deploy/ecosystem.config.cjs`) : le cache du catalogue est en mémoire, deux instances afficheraient des prix différents après une modification dans l'admin. Un serveur 2 Go encaisse largement le trafic d'une boutique ; au-delà, passez à Vercel.

---

## C. Vérifications après chaque mise en ligne

```bash
curl -sI https://www.<domaine>/ | grep -iE "HTTP/|content-security|strict-transport|x-frame|x-robots"
curl -s https://www.<domaine>/robots.txt
```

- `HTTP/2 200` et les en-têtes de sécurité (CSP, HSTS, X-Frame-Options).
- Démo : `X-Robots-Tag: noindex` et `Disallow: /`. Lancement (`NEXT_PUBLIC_ALLOW_INDEXING=1`) : plus de `X-Robots-Tag`, `robots.txt` avec `Allow: /`.
- Sur un téléphone : accueil, une fiche produit, connexion, une commande test (puis annulez-la dans l'admin), une demande de réparation.
- Depuis un ordinateur, avec la base de recette : `npm run build && npm run test:e2e` (37 parcours, dont 1 ignoré sans `supabase/tests/e2e-horloge.sql` et 1 sans `GOOGLE_AUTH_ENABLED=1` : `e2e/parcours.spec.ts`, `e2e/securite.spec.ts` et `e2e/google.spec.ts`, données de test effacées à la fin).
- **Après avoir rouvert la boutique en maintenance** (Admin → Paramètres → Maintenance) : ouvrez la page d'accueil en **navigation privée** et vérifiez qu'elle s'affiche normalement, sans le bandeau « Boutique fermée temporairement ».

## D. Le jour du lancement

1. `NEXT_PUBLIC_SITE_URL` = le domaine définitif ; `NEXT_PUBLIC_ALLOW_INDEXING=1` ; supprimez `NEXT_PUBLIC_DEMO_BANNER`.
2. Reconstruisez (Vercel : *Redeploy* ; serveur : `deploy/mise-a-jour.sh`).
3. Supabase *URL Configuration* et Google Cloud sur le domaine définitif.
4. Section C, puis Google Search Console : ajoutez le domaine et demandez l'indexation de l'accueil.
5. Mettez en place les sauvegardes hebdomadaires et faites un premier essai de restauration (`deploy/sauvegarde/LISEZMOI.md`).
