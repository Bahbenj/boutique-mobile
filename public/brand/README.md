# Logo de Mobile Empire

Source fournie par le client : `logo-mobile-empire-bleu.jpg` (texte noir, éclairs bleus, fond blanc).

Variantes générées par `node scripts/logo-variants.mjs` (à relancer si la source change) :

| Fichier                                   | Usage                                                       |
| ----------------------------------------- | ----------------------------------------------------------- |
| `logo-mobile-empire-clair.png`            | thème sombre : texte blanc, bleu conservé, fond transparent (pied de page) |
| `logo-mobile-empire-clair-horizontal.png` | thème sombre, petites tailles : nom + sous-titre (barre de navigation) |
| `logo-mobile-empire-bleu.png`             | version d'origine, marges retirées (bon de livraison, fonds clairs) |
| `logo-mobile-empire-bleu-horizontal.png`  | version d'origine, petites tailles                          |

Chemins déclarés dans `config/site.ts` → `logo`. Couleurs : `npm run brand:colors -- public/brand/logo-mobile-empire-bleu.jpg` (bleu du logo : `#0684DB`, éclairci en `#1A8FE6` dans le thème pour rester lisible sur fond sombre).

TODO client : une version vectorielle (SVG ou PDF) du logo donnerait un rendu plus net, et un favicon carré (remplacer `app/favicon.ico`).

## Logo 3D (30 novembre 2026)

Source : `reference-client/logo-mobile-empire.jpg` (logo 3D sur fond noir, 1254 × 1254), copié tel quel en `logo-mobile-empire-3d.jpg`. `node scripts/logo-3d.mjs` en tire, sans retoucher le logo (recadrage, redimensionnement, bords de fond fondus) :

| Fichier | Usage |
| --- | --- |
| `logo-mobile-empire-3d-entete.webp` | en-tête du site (40 px de haut) |
| `logo-mobile-empire-3d-embleme.webp` | logo entier (pied de page) |
| `app/icon.png`, `app/apple-icon.png`, `app/favicon.ico`, `icone-192.png`, `icone-512.png` | favicon, icône iPhone, icônes d'application (`app/manifest.ts`) : le motif seul, l'engrenage dans le « O » |
| `app/opengraph-image.jpg` | partage WhatsApp / Facebook, 1200 × 630 |

Les fichiers `*-bleu*` (ancien logo, fond blanc) restent pour l'impression (bon de livraison). TODO client : le fichier d'origine du logo 3D (plus grand ou vectoriel) rendrait les icônes plus nettes (motif source : 130 px).
