/**
 * Catalogue. Données statiques en attendant le back-office : les fonctions
 * d'accès (lib/catalog.ts) sont le seul point à rebrancher sur une API / BDD.
 *
 * Produits de la fiche remplie par le client le 30 novembre 2026 : prix, stock,
 * couleurs et garantie donnés par lui. Ce fichier sert de catalogue de secours
 * (site sans base) et de source à supabase/seed.sql (nouvelle installation) et
 * à supabase/import-fiche-client.sql (base déjà installée). Règles :
 *  - aucune caractéristique technique inventée : seules celles écrites par le client ;
 *  - aucun nom de marque sans confirmation de l'authenticité du produit ;
 *  - photos du client dans public/photos (jamais les affiches de reference-client/,
 *    jamais d'image chargée depuis Facebook) ; sinon visuel provisoire du rayon.
 */

/** Lien d'un rayon (les rayons se gèrent dans l'admin : n'importe quel slug). */
export type CategorySlug = string;

export type Category = {
  slug: CategorySlug;
  label: string;
  title: string; // titre de la page boutique filtrée
  description: string;
  image: string;
  alt: string;
  /** false : catégorie masquée (absente du site avec ses produits). */
  isActive?: boolean;
};

/** Visuel provisoire d'un rayon (à remplacer par une vraie photo de public/photos). */
const placeholder = (slug: CategorySlug) => `/photos/provisoire/${slug}.svg`;

/** Rayons, dans l'ordre d'affichage (menu de la boutique, grille de l'accueil). */
export const categories: Category[] = [
  {
    slug: "smartphones",
    label: "Smartphones",
    title: "Smartphones",
    description: "Samsung, Tecno et autres marques.",
    image: placeholder("smartphones"),
    alt: "Visuel provisoire : smartphone",
  },
  {
    slug: "telephones-touches",
    label: "Téléphones à touches",
    title: "Téléphones à touches",
    description: "Téléphones à touches Itel et Tecno.",
    image: placeholder("telephones-touches"),
    alt: "Visuel provisoire : téléphone à touches",
  },
  {
    slug: "ecouteurs-casques",
    label: "Écouteurs & casques",
    title: "Écouteurs et casques",
    description: "Écouteurs sans fil et casques Bluetooth.",
    image: "/photos/casque-anc-yesido-640.webp",
    alt: "Casque Bluetooth Yesido noir",
  },
  {
    slug: "montres",
    label: "Montres connectées",
    title: "Montres connectées",
    description: "Montres connectées pour tous les jours.",
    image: "/photos/montre-yesido-io22-600.webp",
    alt: "Montres connectées Yesido IO22",
  },
  {
    slug: "accessoires",
    label: "Chargeurs & câbles",
    title: "Chargeurs et câbles",
    description: "Chargeurs, câbles, batteries externes et stations de charge.",
    image: "/photos/station-charge-3en1-627.webp",
    alt: "Station de charge sans fil 3 en 1",
  },
  {
    slug: "protections",
    label: "Coques & protections",
    title: "Coques et protections",
    description: "Coques Samsung et Tecno, verres trempés.",
    image: placeholder("protections"),
    alt: "Visuel provisoire : protection",
  },
  {
    slug: "gadgets",
    label: "Gadgets",
    title: "Gadgets",
    description: "Loupes d'écran et petits accessoires malins.",
    image: placeholder("gadgets"),
    alt: "Visuel provisoire : loupe",
  },
];

export type ProductImage = {
  src: string;
  alt: string;
  /**
   * Image qui n'est pas la photo du produit vendu (visuel de marque, de fournisseur ou de
   * banque d'images) : mention « Image illustrative » sous la photo (fiche, grille, panier).
   * Mettre `illustrative: true` sur une image pour l'activer ; une photo déposée dans
   * l'admin ne l'a jamais (lib/catalog.ts : seules les images de ce fichier la gardent).
   */
  illustrative?: boolean;
};


export type StorageOption = { label: string; price: number; oldPrice?: number };

export type Condition = "neuf" | "occasion" | "reconditionne";

export type Product = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: CategorySlug;
  condition: Condition;
  /** Prix de base (= première option de stockage s'il y en a). */
  price: number;
  /** Ancien prix barré : affiche le badge « Promo -X % ». */
  oldPrice?: number;
  images: ProductImage[];
  colors?: { name: string; hex: string }[];
  storage?: StorageOption[];
  /** Titre du choix d'option sur la fiche (« Modèle compatible » pour une coque) ; défaut « Capacité ». */
  optionLabel?: string;
  /**
   * Prix « à partir de » : le prix exact dépend du modèle. Affiché « dès … »,
   * commandé sur WhatsApp seulement (jamais dans le panier : le montant
   * d'une commande ne se corrige pas après coup).
   */
  priceFrom?: boolean;
  /**
   * Prix sur demande : ni prix ni stock affichés (inconnus), commande sur WhatsApp
   * seulement. Pour un produit en vente dont le client n'a pas donné le prix.
   */
  priceOnRequest?: boolean;
  /** ≤ 3 : « Stock limité » ; 0 : « Rupture » (ajout au panier désactivé). */
  stock: number;
  /** Occasion / reconditionné : état esthétique et santé de batterie (%). */
  grade?: "Comme neuf" | "Très bon état" | "Bon état";
  battery?: number;
  highlights: string[];
  specs: [label: string, value: string][];
  description: string;
  isNew: boolean;
  /** Pastille libre affichée en or (ex. « Promo » sans ancien prix connu). */
  tag?: string;
  /** Livraison offerte : une commande contenant ce produit ne paie pas la livraison. */
  freeDelivery?: boolean;
  /** Couleur de fond des photos (#rrggbb) : photo entière sur ce fond au lieu d'être recadrée. */
  imageBg?: string;
  isFeatured: boolean; // mis en avant sur l'accueil
  isActive: boolean; // false : masqué du site
  /** Avis clients publiés (migration 24) : note moyenne, nombre, % qui recommandent. */
  rating?: { average: number; count: number; recommendPct: number };
};

/** Champs facultatifs à la saisie, complétés par withDefaults. */
type ProductInput = Omit<Product, "condition" | "isNew" | "isFeatured" | "isActive"> &
  Partial<Pick<Product, "condition" | "isNew" | "isFeatured" | "isActive">>;

const withDefaults = (p: ProductInput): Product => ({
  condition: "neuf",
  isNew: false,
  isFeatured: false,
  isActive: true,
  ...p,
});

const img = (slug: CategorySlug, alt: string): ProductImage => ({ src: placeholder(slug), alt: `${alt} (visuel provisoire)` });

// Visuels : photos fournies par le client (public/photos, optimisées par
// npm run photos:optimize) ; à défaut, visuel provisoire du rayon.
const photo = (file: string, alt: string): ProductImage => ({ src: `/photos/${file}`, alt });

/**
 * Visuels de marques ou de fournisseurs envoyés par le client (public/photos/fournisseurs,
 * `node scripts/photos-fournisseurs.mjs`) : provisoires, à remplacer par ses vraies photos.
 */
const supplier = (file: string, alt: string): ProductImage => ({ src: `/photos/fournisseurs/${file}`, alt, illustrative: true });

/**
 * Visuels officiels des marques trouvés sur Internet (public/photos/officielles,
 * `node scripts/photos-officielles.mjs`, provenance dans CREDITS-IMAGES.md) :
 * provisoires, à remplacer par les vraies photos du client.
 */
const official = (file: string, alt: string): ProductImage => ({ src: `/photos/officielles/${file}`, alt, illustrative: true });

/**
 * Images illustratives (public/photos/illustratives, `node scripts/photos-illustratives.mjs`,
 * provenance et licence dans CREDITS-IMAGES.md) : le même modèle (visuel officiel) ou le même
 * type de produit (banque d'images libre, sans marque visible). Provisoires.
 */
const illustration = (file: string, alt: string): ProductImage => ({ src: `/photos/illustratives/${file}`, alt, illustrative: true });

// Couleurs des pastilles (teinte indicative du coloris annoncé par le client)
const NOIR = { name: "Noir", hex: "#1c1c1e" };
const GRIS = { name: "Gris", hex: "#8e8e93" };
const BLANC = { name: "Blanc", hex: "#f2f2f0" };
const ORANGE = { name: "Orange", hex: "#e8772e" };

const NBSP = " ";
/** « Aléatoire » dans la fiche du client : pas de choix de couleur. */
const RANDOM_COLOR = "Couleur selon arrivage";
/** « De 500 FCFA à 1 000 FCFA selon le modèle » (espaces insécables). */
const range = (min: string, max: string) => `De ${min}${NBSP}FCFA à ${max}${NBSP}FCFA selon le modèle`;

// Caractéristiques du Galaxy A07 écrites par le client (fiche, page 4), communes aux deux capacités
const galaxyA07Specs: Product["specs"] = [
  ["Écran", `6,7${NBSP}pouces`],
  ["Appareil photo arrière", `50${NBSP}MP (principal) et 2${NBSP}MP (secondaire)`],
  ["Caméra frontale", `8${NBSP}MP`],
  ["Vidéo", "Full HD 1080p"],
  ["Batterie", `5${NBSP}000${NBSP}mAh, non amovible`],
  ["Recharge", "USB Type-C"],
  ["Processeur", `MediaTek Helio G99, octa-core, gravure 6${NBSP}nm`],
  ["Processeur graphique", "Mali-G57 MC2"],
  ["Wi-Fi", `2,4${NBSP}GHz et 5${NBSP}GHz`],
  ["Bluetooth", "5.3"],
  ["GPS", "Oui"],
  ["Prise écouteurs", `Jack 3,5${NBSP}mm`],
  ["Lecteur d'empreinte", "Oui"],
  ["Double SIM", "Oui"],
];

/** Téléphones à touches de la fiche : [slug, nom, marque, prix, stock], tous noirs et sans garantie. */
const featurePhones = [
  ["itel-t5606", "Itel T5606", "Itel", 8_000, 10],
  ["itel-2167", "Itel 2167", "Itel", 7_500, 5],
  ["itel-2160", "Itel 2160", "Itel", 7_000, 11],
  ["tecno-t302", "Tecno T302", "Tecno", 8_500, 6],
  ["tecno-t528", "Tecno T528", "Tecno", 10_000, 2],
] as const;

// Source : fiche remplie par le client le 30 novembre 2026
// (reference-client/Mobile_Empire_fiche_a_remplir.pdf, hors du dépôt).
// Tous les produits sont neufs. Caractéristiques : seulement celles écrites
// par le client (Galaxy A07 et Tecno Pop 20) ; aucune pour les autres.
// Marques : seulement celles que le client écrit, ou visibles sur ses photos (Yesido).
const productInputs: ProductInput[] = [
  // --- Smartphones ---------------------------------------------------------------
  // Galaxy A07 : deux fiches, car le stock et les couleurs diffèrent selon la capacité
  {
    id: "p-galaxy-a07-128",
    slug: "samsung-galaxy-a07-128go",
    name: "Samsung Galaxy A07 128 Go",
    brand: "Samsung",
    category: "smartphones",
    price: 75_000,
    images: [
      supplier("samsung-galaxy-a07-noir.webp", "Samsung Galaxy A07 noir, de dos et de face"),
      supplier("samsung-galaxy-a07-vert.webp", "Samsung Galaxy A07 vert, de dos et de face"),
    ],
    imageBg: "#ffffff",
    stock: 4,
    highlights: [`128${NBSP}Go de stockage, 4${NBSP}Go de RAM`, RANDOM_COLOR, "Garantie 1 mois"],
    specs: galaxyA07Specs,
    description: `Samsung Galaxy A07 neuf, 128${NBSP}Go de stockage et 4${NBSP}Go de RAM. ${RANDOM_COLOR}. Garantie 1 mois.`,
    isFeatured: true,
  },
  {
    id: "p-galaxy-a07-64",
    slug: "samsung-galaxy-a07-64go",
    name: "Samsung Galaxy A07 64 Go",
    brand: "Samsung",
    category: "smartphones",
    price: 62_500,
    images: [
      supplier("samsung-galaxy-a07-noir.webp", "Samsung Galaxy A07 noir, de dos et de face"),
    ],
    imageBg: "#ffffff",
    colors: [NOIR, GRIS],
    stock: 2,
    highlights: [`64${NBSP}Go de stockage, 3${NBSP}Go de RAM`, "Noir ou gris", "Garantie 1 mois"],
    specs: galaxyA07Specs,
    description: `Samsung Galaxy A07 neuf, 64${NBSP}Go de stockage et 3${NBSP}Go de RAM, en noir ou en gris. Garantie 1 mois.`,
  },
  {
    id: "p-galaxy-a17",
    slug: "samsung-galaxy-a17",
    name: "Samsung Galaxy A17",
    brand: "Samsung",
    category: "smartphones",
    price: 95_000,
    images: [
      official("samsung-galaxy-a17-noir.webp", "Samsung Galaxy A17 noir, de face et de dos"),
      official("samsung-galaxy-a17-noir-dos.webp", "Samsung Galaxy A17 noir, de dos"),
      official("samsung-galaxy-a17-noir-profil.webp", "Samsung Galaxy A17 noir, de trois quarts"),
    ],
    imageBg: "#ffffff",
    stock: 5,
    highlights: [`128${NBSP}Go de stockage, 4${NBSP}Go de RAM`, RANDOM_COLOR, "Garantie 1 mois"],
    specs: [],
    description: `Samsung Galaxy A17 neuf, 128${NBSP}Go de stockage et 4${NBSP}Go de RAM. ${RANDOM_COLOR}. Garantie 1 mois.`,
    isFeatured: true,
  },
  {
    id: "p-galaxy-a16",
    slug: "samsung-galaxy-a16",
    name: "Samsung Galaxy A16",
    brand: "Samsung",
    category: "smartphones",
    price: 80_000,
    images: [
      official("samsung-galaxy-a16-noir.webp", "Samsung Galaxy A16 noir, de dos et de face"),
      official("samsung-galaxy-a16-gris.webp", "Samsung Galaxy A16 gris, de dos et de face"),
    ],
    imageBg: "#ffffff",
    stock: 6,
    highlights: [`128${NBSP}Go de stockage, 4${NBSP}Go de RAM`, RANDOM_COLOR, "Sans garantie"],
    specs: [],
    description: `Samsung Galaxy A16 neuf, 128${NBSP}Go de stockage et 4${NBSP}Go de RAM. ${RANDOM_COLOR}. Vendu sans garantie.`,
  },
  {
    id: "p-galaxy-z-fold-8",
    slug: "samsung-galaxy-z-fold-8",
    name: "Samsung Galaxy Z Fold 8",
    brand: "Samsung",
    category: "smartphones",
    price: 930_000,
    images: [
      supplier("samsung-galaxy-z-fold-8-gris.webp", "Samsung Galaxy Z Fold 8 gris, déplié, de dos et de face"),
      supplier("samsung-galaxy-z-fold-8-profil.webp", "Samsung Galaxy Z Fold 8 gris, de profil"),
      supplier("samsung-galaxy-z-fold-8-blanc.webp", "Samsung Galaxy Z Fold 8 blanc, déplié"),
    ],
    imageBg: "#ffffff",
    stock: 1,
    highlights: [`512${NBSP}Go de stockage, 16${NBSP}Go de RAM`, RANDOM_COLOR, "Garantie 3 mois"],
    specs: [],
    description: `Samsung Galaxy Z Fold 8 neuf, 512${NBSP}Go de stockage et 16${NBSP}Go de RAM. ${RANDOM_COLOR}. Garantie 3 mois.`,
    isFeatured: true,
  },
  {
    id: "p-tecno-pop-20",
    slug: "tecno-pop-20",
    name: "Tecno Pop 20",
    brand: "Tecno",
    category: "smartphones",
    price: 70_000,
    images: [
      supplier("tecno-pop-20-noir.webp", "Tecno Pop 20 noir, de dos et de face"),
    ],
    imageBg: "#ffffff",
    colors: [NOIR, GRIS],
    stock: 5,
    highlights: [`64${NBSP}Go de stockage, 4${NBSP}Go de RAM`, `Écran 6,75${NBSP}pouces, 120${NBSP}Hz`, `Batterie 5${NBSP}000${NBSP}mAh`, "Sans garantie"],
    // Caractéristiques écrites par le client (fiche, page 5)
    specs: [
      ["Écran", `6,75${NBSP}pouces, LCD, 720 × 1600 pixels (HD+), 120${NBSP}Hz`],
      ["Appareil photo arrière", `13${NBSP}MP, double flash`],
      ["Caméra frontale", `8${NBSP}MP`],
      ["Batterie", `5${NBSP}000${NBSP}mAh`],
      ["Charge rapide", `15${NBSP}W`],
      ["Port de charge", "USB Type-C"],
      ["Processeur", "UNISOC T7250, octa-core"],
      ["Processeur graphique", "Mali-G57"],
      ["Connexions", "Wi-Fi, Bluetooth, GPS, radio FM, OTG"],
      ["Lecteur d'empreinte", "Latéral"],
      ["Télécommande infrarouge", "Oui"],
      ["Double SIM", "Oui"],
    ],
    description: `Tecno Pop 20 neuf, 64${NBSP}Go de stockage et 4${NBSP}Go de RAM, en noir ou en gris. Vendu sans garantie.`,
    isFeatured: true,
  },
  {
    id: "p-tecno-spark-40",
    slug: "tecno-spark-40",
    name: "Tecno Spark 40",
    brand: "Tecno",
    category: "smartphones",
    price: 90_000,
    images: [illustration("tecno-spark-40.webp", "Tecno Spark 40 blanc, de dos")],
    imageBg: "#111111",
    // « Blanc sale » dans la fiche du client. TODO client : confirmer le nom du coloris
    colors: [{ name: "Blanc cassé", hex: "#e9e4d8" }, GRIS],
    stock: 3,
    highlights: [`128${NBSP}Go de stockage, 6${NBSP}Go de RAM`, "Sans garantie"],
    specs: [],
    description: `Tecno Spark 40 neuf, 128${NBSP}Go de stockage et 6${NBSP}Go de RAM. Vendu sans garantie.`,
    isFeatured: true,
  },

  // --- Téléphones à touches -------------------------------------------------------------
  ...featurePhones.map(
    ([slug, name, brand, price, stock]): ProductInput => ({
      id: `p-${slug}`,
      slug,
      name,
      brand,
      category: "telephones-touches",
      price,
      images: [img("telephones-touches", name)],
      colors: [NOIR],
      stock,
      highlights: ["Téléphone à touches", "Noir", "Sans garantie"],
      specs: [],
      description: `${name} neuf, téléphone à touches, noir. Vendu sans garantie.`,
    }),
  ),

  // --- Écouteurs et casques --------------------------------------------------------
  {
    id: "p-casque-super-bass",
    slug: "casque-bluetooth-super-bass",
    name: "Casque Bluetooth Super Bass",
    brand: "",
    category: "ecouteurs-casques",
    price: 10_000,
    images: [
      supplier("casque-super-bass-noir-orange.webp", "Casque Bluetooth Super Bass noir et orange"),
    ],
    imageBg: "#ffffff",
    stock: 10,
    // Pastille : affiche « Super promo ». TODO client : à confirmer. Livraison jamais offerte (réponse du client)
    tag: "Promo",
    highlights: ["Bluetooth", "Super Bass", "Noir ou orange"],
    specs: [],
    description: "Casque Bluetooth aux basses renforcées, en noir ou en orange.",
    isFeatured: true,
  },
  {
    id: "p-casque-hepu",
    slug: "casque-bluetooth-hepu",
    name: "Casque Bluetooth Hepu",
    brand: "",
    category: "ecouteurs-casques",
    price: 10_000,
    images: [img("ecouteurs-casques", "Casque Bluetooth Hepu")],
    colors: [NOIR],
    stock: 7,
    highlights: ["Bluetooth", "Noir"],
    specs: [],
    description: "Casque Bluetooth Hepu, noir.",
  },
  {
    id: "p-ecouteurs-conduction",
    slug: "ecouteurs-conduction-air-yesido",
    name: "Écouteurs à conduction d'air",
    // Marque retirée : seule la photo d'un modèle Yesido noir l'indiquait ; le produit vendu
    // est blanc (visuel du client, sans marque). TODO client : marque et modèle exacts
    brand: "",
    category: "ecouteurs-casques",
    price: 4_000,
    images: [
      supplier("ecouteurs-conduction-air-blanc.webp", "Écouteurs à conduction d'air blancs, tour de nuque"),
    ],
    imageBg: "#ffffff",
    colors: [BLANC],
    stock: 15,
    highlights: ["Hors de l'oreille", "Bluetooth 5.3", `10${NBSP}h d'autonomie`],
    specs: [
      ["Type", "Conduction d'air, hors de l'oreille"],
      ["Connexion", "Bluetooth 5.3"],
      ["Autonomie", `10${NBSP}h`],
    ],
    description: "Le son sans rien dans l'oreille, dans un format léger.",
    isNew: true,
    isFeatured: true,
  },
  {
    id: "p-ecouteurs-sans-fil",
    slug: "ecouteurs-sans-fil",
    name: "Écouteurs sans fil",
    brand: "",
    category: "ecouteurs-casques",
    price: 3_000,
    priceFrom: true,
    images: [illustration("ecouteurs-sans-fil.webp", "Écouteurs sans fil noirs et leur boîtier de charge")],
    stock: 20,
    highlights: [range("3 000", "10 000"), RANDOM_COLOR],
    specs: [],
    description: "Écouteurs sans fil avec leur boîtier de charge. Demandez-nous les modèles et coloris disponibles.",
  },
  {
    id: "p-casque-p47",
    slug: "casque-p47",
    name: "Casque P47",
    brand: "",
    category: "ecouteurs-casques",
    price: 2_500,
    images: [img("ecouteurs-casques", "Casque P47")],
    colors: [NOIR, { name: "Blanc et rose", hex: "#f4d3da" }],
    stock: 7,
    highlights: ["Noir, ou blanc et rose"],
    specs: [],
    description: "Casque P47, en noir ou en blanc et rose.",
  },
  {
    id: "p-ecouteurs-toutes-marques",
    slug: "ecouteurs-toutes-marques",
    name: "Écouteurs toutes marques",
    brand: "",
    category: "ecouteurs-casques",
    price: 1_000,
    priceFrom: true,
    images: [img("ecouteurs-casques", "Écouteurs")],
    stock: 70,
    highlights: [range("1 000", "2 000")],
    specs: [],
    description: "Écouteurs de plusieurs marques. Prix selon le modèle : demandez-nous ceux qui sont disponibles.",
  },
  // Retirés de la vente : absents de la fiche du client, qui n'a pas dit si ces
  // deux casques sont le même produit. TODO client : les remettre en vente ou non
  {
    id: "p-casque-anc-yesido",
    slug: "casque-bluetooth-anc-yesido",
    name: "Casque Bluetooth ANC Yesido",
    brand: "Yesido",
    category: "ecouteurs-casques",
    price: 25_000, // TODO client : prix
    images: [photo("casque-anc-yesido-640.webp", "Casque Bluetooth Yesido noir, arceau réglable et coussinets en similicuir")],
    imageBg: "#ffffff",
    stock: 5,
    highlights: ["Réduction de bruit active (ANC)", "Bluetooth"],
    specs: [],
    description: "Casque Bluetooth Yesido à réduction de bruit active.",
    isActive: false,
  },
  {
    id: "p-ep07",
    slug: "casque-anc-ep07",
    name: "Casque ANC EP07",
    brand: "",
    category: "ecouteurs-casques",
    price: 20_000, // TODO client : prix
    images: [img("ecouteurs-casques", "Casque ANC EP07")],
    stock: 10,
    highlights: [`Réduction de bruit 35${NBSP}dB`, "Bluetooth 5.3", `Jusqu'à 60${NBSP}h d'autonomie`],
    specs: [
      ["Connexion", "Bluetooth 5.3"],
      ["Réduction de bruit", `Active (ANC), jusqu'à 35${NBSP}dB`],
      ["Autonomie sans ANC", `50 à 60${NBSP}h`],
      ["Autonomie avec ANC", `30 à 40${NBSP}h`],
    ],
    description: "Casque à réduction de bruit active : coupez-vous du bruit et profitez de votre musique.",
    isActive: false,
  },

  // --- Montres connectées ------------------------------------------------------------------
  // Toujours en vente (réponse du client, 30/11/2026) ; ni prix ni stock dans sa fiche :
  // « Prix sur demande », commande sur WhatsApp. TODO client : prix et stock
  {
    id: "p-montre-io22",
    slug: "montre-connectee-yesido-io22",
    name: "Montre connectée Yesido IO22",
    brand: "Yesido",
    category: "montres",
    price: 0,
    priceOnRequest: true,
    images: [photo("montre-yesido-io22-600.webp", "Deux montres connectées Yesido IO22 noires, écrans allumés")],
    imageBg: "#ffffff",
    stock: 0,
    highlights: ["Deux bracelets", "Jusqu'à 5 jours d'autonomie", "Résistante à l'eau IP67"],
    // Textes de la fiche fournie par le client (montre-yesido-io22-fiche.jpg)
    specs: [
      ["Écran", "Tactile HD, haute résolution, lisible même en plein soleil"],
      ["Santé", "Fréquence cardiaque, sommeil, pas et calories brûlées, entraînement multisports"],
      ["Notifications", "Appels, SMS et réseaux sociaux (WhatsApp, Facebook…)"],
      ["Connexion", "Bluetooth, compatible iOS et Android"],
      ["Autonomie", "Jusqu'à 5 jours d'utilisation, 30 jours en veille"],
      ["Bracelet", "Silicone ou métal, deux couleurs"],
      ["Étanchéité", "IP67"],
      ["Autres", "Contrôle de la musique, rappel de sédentarité, chronomètre et alarmes, localisation du téléphone"],
    ],
    description:
      "Une montre connectée légère et moderne : santé, sport et notifications au poignet, jusqu'à 5 jours sans recharge.",
    isNew: true,
  },

  // --- Chargeurs, câbles et batteries ---------------------------------------------------
  {
    id: "p-chargeur-iphone-45w",
    slug: "chargeur-45w-iphone",
    name: "Chargeur 45 W pour iPhone", // espace simple : le nom sert aussi à la recherche
    brand: "",
    category: "accessoires",
    price: 5_000,
    images: [img("accessoires", "Chargeur 45 W pour iPhone")],
    colors: [BLANC],
    stock: 12,
    highlights: [`45${NBSP}W`, "Pour iPhone", "Blanc"],
    specs: [],
    description: `Chargeur 45${NBSP}W pour iPhone, blanc.`,
  },
  {
    id: "p-chargeur-type-c",
    slug: "chargeur-original-type-c",
    name: "Chargeur original Type-C",
    brand: "",
    category: "accessoires",
    price: 3_000,
    images: [img("accessoires", "Chargeur Type-C")],
    colors: [NOIR],
    stock: 10,
    highlights: ["Type-C", "Noir"],
    specs: [],
    description: "Chargeur original Type-C, noir.",
  },
  {
    id: "p-station-3en1",
    slug: "station-charge-sans-fil-3-en-1",
    name: "Station de charge sans fil 3 en 1",
    brand: "",
    category: "accessoires",
    price: 17_500,
    images: [
      supplier("station-charge-3-en-1-noire.webp", "Station de charge sans fil 3 en 1 noire"),
      supplier("station-charge-3-en-1-appareils.webp", "Station de charge 3 en 1 noire avec une montre, des écouteurs et des téléphones"),
      supplier("station-charge-3-en-1-schema.webp", "Station de charge 3 en 1 : emplacements montre, écouteurs et téléphone"),
      photo("station-charge-3en1-627.webp", "Station de charge 3 en 1 argentée avec support de montre et câble USB"),
    ],
    imageBg: "#ffffff",
    colors: [NOIR, GRIS],
    stock: 3,
    highlights: ["Charge sans fil", "Support de montre", "3 en 1"],
    specs: [],
    description: "Rechargez plusieurs appareils au même endroit, montre comprise, sur une seule station. Vérifiez avec nous la compatibilité avec vos appareils.",
    isFeatured: true,
  },
  {
    id: "p-batterie-porte-cles",
    slug: "mini-batterie-porte-cles",
    name: "Mini batterie porte-clés",
    brand: "",
    category: "accessoires",
    price: 3_500,
    images: [photo("batterie-porte-cles-640.webp", "Quatre mini batteries porte-clés : noir et rouge, noir et argent, blanc, rose")],
    imageBg: "#d9ebf5",
    stock: 2,
    highlights: ["USB-C + Lightning", "Format porte-clés", RANDOM_COLOR],
    specs: [["Connecteurs", "USB-C et Lightning intégrés"]],
    description: "Une batterie d'appoint qui tient sur votre trousseau de clés, pour Android comme pour iPhone.",
  },
  {
    id: "p-chargeurs-marques",
    slug: "chargeurs-hepu-hoyando-super",
    name: "Chargeurs Hepu, Hoyando et Super",
    brand: "",
    category: "accessoires",
    price: 500,
    priceFrom: true,
    images: [img("accessoires", "Chargeurs")],
    stock: 70,
    highlights: [range("500", "1 500"), "Hepu, Hoyando ou Super"],
    specs: [],
    description: "Chargeurs Hepu, Hoyando et Super. Prix selon le modèle : demandez-nous celui qui convient à votre téléphone.",
  },
  {
    id: "p-cable-3-tetes",
    slug: "cable-3-tetes",
    name: "Câble 3 têtes",
    brand: "",
    category: "accessoires",
    price: 500,
    priceFrom: true,
    images: [img("accessoires", "Câble 3 têtes")],
    stock: 50,
    highlights: [range("500", "1 000")],
    specs: [],
    description: "Câble de charge à trois têtes. Prix selon le modèle.",
  },
  {
    id: "p-batteries-externes",
    slug: "batteries-externes",
    name: "Batteries externes Tecno, Itel et Samsung",
    brand: "",
    category: "accessoires",
    price: 1_000,
    priceFrom: true,
    images: [img("accessoires", "Batterie externe")],
    stock: 20,
    highlights: [range("1 000", "5 000"), "Tecno, Itel ou Samsung"],
    specs: [],
    description: "Batteries externes Tecno, Itel et Samsung. Prix selon le modèle : demandez-nous celles qui sont disponibles.",
  },

  // --- Coques et protections ------------------------------------------------------------
  {
    id: "p-coques-samsung",
    slug: "coques-samsung",
    name: "Coques Samsung Galaxy",
    brand: "",
    category: "protections",
    price: 1_000,
    optionLabel: "Modèle compatible",
    storage: ["A17", "A16", "A15", "A05", "A06"].map((m) => ({ label: `Galaxy ${m}`, price: 1_000 })),
    images: [img("protections", "Coque Samsung Galaxy")],
    stock: 30,
    highlights: ["Galaxy A17, A16, A15, A05 et A06", RANDOM_COLOR],
    specs: [],
    description: "Coques pour Samsung Galaxy A17, A16, A15, A05 et A06. Choisissez le modèle de votre téléphone.",
  },
  {
    id: "p-coques-tecno",
    slug: "coques-tecno",
    name: "Coques Tecno",
    brand: "",
    category: "protections",
    price: 1_000,
    optionLabel: "Modèle compatible",
    storage: ["Pop 20", "Pop 10", "Pop 9", "Pop 7", "BG6"].map((m) => ({ label: m, price: 1_000 })),
    images: [img("protections", "Coque Tecno")],
    colors: [NOIR, GRIS, ORANGE, { name: "Bleu", hex: "#1f5fbf" }],
    stock: 70,
    highlights: ["Pop 20, Pop 10, Pop 9, Pop 7 et BG6", "Noir, gris, orange ou bleu"],
    specs: [],
    description: "Coques pour Tecno Pop 20, Pop 10, Pop 9, Pop 7 et BG6. Choisissez le modèle de votre téléphone et la couleur.",
  },
  {
    id: "p-verre-trempe",
    slug: "verre-trempe",
    name: "Verre trempé toutes marques",
    brand: "",
    category: "protections",
    price: 500,
    priceFrom: true,
    images: [illustration("verre-trempe.webp", "Verre trempé tenu à la main, bord noir")],
    // Photo entière sur son propre fond bleu clair (aucun recadrage sur la fiche)
    imageBg: "#a6bbc2",
    stock: 200,
    highlights: [range("500", "1 000"), "Toutes marques"],
    specs: [],
    description: "Protection d'écran en verre trempé, pour toutes les marques. Prix selon le modèle de votre téléphone.",
  },

  // --- Gadgets -----------------------------------------------------------------------------
  // Toujours en vente (réponse du client, 30/11/2026) ; ni prix ni stock dans sa fiche :
  // « Prix sur demande », commande sur WhatsApp. TODO client : prix, stock et photo
  {
    id: "p-loupe",
    slug: "loupe-ecran",
    name: "Loupe d'écran",
    brand: "",
    category: "gadgets",
    price: 0,
    priceOnRequest: true,
    images: [img("gadgets", "Loupe d'écran")],
    stock: 0,
    highlights: [],
    specs: [],
    description: "Loupe d'écran pour smartphone : l'image de votre téléphone en plus grand, pour vos vidéos.",
  },

  // --- Brouillons MASQUÉS (visuels envoyés par le client le 30/11/2026) : jamais affichés tant
  // que le client n'a pas confirmé le nom et le prix ; publication depuis l'admin
  // (A-FAIRE-AVANT-LANCEMENT.md). Prix lus sur l'ancienne boutique, à confirmer ; stock inconnu.
  {
    id: "p-hepu-hp685",
    slug: "ecouteurs-hepu-hp-685",
    name: "Écouteurs Hepu HP-685",
    brand: "Hepu",
    category: "ecouteurs-casques",
    price: 12_500, // TODO client : prix probable (ancienne boutique), à confirmer
    images: [supplier("ecouteurs-hepu-hp-685.webp", "Écouteurs Hepu HP-685 ouverts sur l'oreille, beige et noir, devant leur boîte")],
    stock: 0, // TODO client : stock
    highlights: [],
    specs: [],
    description: "Écouteurs Hepu HP-685, ouverts sur l'oreille.",
    isActive: false,
  },
  {
    id: "p-hepu-h639",
    slug: "ecouteurs-hepu-h639",
    name: "Écouteurs Hepu H639", // TODO client : H639 (visuel) ou H649 (ancienne boutique) ?
    brand: "Hepu",
    category: "ecouteurs-casques",
    price: 13_500, // TODO client : prix probable (ancienne boutique), à confirmer
    images: [
      supplier("ecouteurs-hepu-h639.webp", "Écouteurs sans fil Hepu noirs dans leur boîtier gris ouvert"),
      supplier("ecouteurs-hepu-h639-autonomie.webp", "Boîtier Hepu H639 tenu en main, « Autonomie 5 jours »"),
    ],
    imageBg: "#ffffff",
    stock: 0, // TODO client : stock
    highlights: [],
    specs: [],
    description: "Écouteurs sans fil Hepu avec leur boîtier de charge.",
    isActive: false,
  },
  {
    id: "p-tablette-lcd",
    slug: "tablette-ecriture-lcd-rose",
    name: "Tablette d'écriture LCD rose",
    brand: "",
    category: "gadgets",
    price: 0,
    priceOnRequest: true, // TODO client : prix ; d'ici là, commande sur WhatsApp seulement
    images: [supplier("tablette-ecriture-lcd-rose.webp", "Tablette d'écriture LCD rose avec son stylet, dessin vert sur écran noir")],
    imageBg: "#ffffff",
    stock: 0,
    highlights: [],
    specs: [],
    description: "Tablette d'écriture LCD rose avec son stylet.",
    isActive: false,
  },
];

/** Rayons d'accessoires (fiche du client : « casques, chargeurs, montres »). */
const ACCESSORY_CATEGORIES = new Set(["ecouteurs-casques", "montres", "accessoires", "protections", "gadgets"]);
/** Accessoires et téléphones d'occasion : garantie et retour 24 h (réponse du client, 30/11/2026). */
export const ACCESSORY_WARRANTY = "Garantie et retour : 24 h";
export const isAccessory = (p: Pick<Product, "category">) => ACCESSORY_CATEGORIES.has(p.category);

export const products: Product[] = productInputs.map(withDefaults).map((p) =>
  (isAccessory(p) || p.condition === "occasion") && !p.highlights.includes(ACCESSORY_WARRANTY) ? { ...p, highlights: [...p.highlights, ACCESSORY_WARRANTY] } : p,
);

/**
 * Anciens produits d'exemple remplacés par la fiche du client : supprimés de la
 * base par supabase/import-fiche-client.sql, ou seulement masqués s'ils ont
 * déjà été commandés (les commandes gardent leur lien).
 */
export const retiredProductSlugs = ["smartphone-samsung", "smartphone-tecno"];
