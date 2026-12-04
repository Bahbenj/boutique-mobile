/**
 * Configuration centrale du site.
 * Tout le contenu propre au commerçant se modifie ici : identité, couleurs,
 * contact, horaires, livraison, paiement. Les composants ne codent rien en dur.
 *
 * Une fois Supabase branché (étape 4), les zones de livraison, les modes de
 * paiement et les infos du magasin sont lus depuis la base (modifiables dans
 * /admin/parametres) ; les valeurs ci-dessous servent de repli et de modèle.
 */

export const siteConfig = {
  // --- Identité -----------------------------------------------------------
  name: "Mobile Empire",
  /** Monogramme du logo texte, en attendant le vrai logo (voir `logo`). */
  shortName: "ME",
  slogan: "Vendre avec passion, servir avec excellence.",
  /** Sous-titre de la page Facebook du magasin. */
  tagline: "smartphone repair & E-commerce",
  description: "Votre destination incontournable pour la réparation et la vente de matériel électronique à Bamako",
  /** Année d'ouverture : affichée « Depuis 2018 ». */
  since: 2018,
  // Dernier repli de l'adresse publique (lib/site-mode.ts) : NEXT_PUBLIC_SITE_URL d'abord,
  // puis l'adresse de production Vercel. TODO client : domaine définitif dans NEXT_PUBLIC_SITE_URL.
  url: "http://localhost:3000",
  locale: "fr-ML",
  /** Fuseau du magasin : « aujourd'hui », statistiques, dates des commandes. */
  timeZone: "Africa/Bamako",
  currency: "XOF", // franc CFA (UEMOA), sans décimales
  currencyLabel: "FCFA",
  /**
   * Logo du client (public/brand/).
   * `onDark` : logo 3D sur fond noir (logo-mobile-empire.jpg, 30/11/2026), variantes de
   * `node scripts/logo-3d.mjs` : logo entier (pied de page) et nom + sous-titre (en-tête,
   * ~40 px), bords fondus dans le fond sombre, logo lui-même inchangé.
   * `onLight` : ancien logo, texte noir sur blanc, pour l'impression (bon de livraison :
   * le logo 3D y imprimerait un rectangle noir) ; variantes de `node scripts/logo-variants.mjs`.
   * Les versions `*Compact` servent aux petites tailles. null = logo texte.
   */
  logo: {
    onDark: "/brand/logo-mobile-empire-3d-embleme.webp" as string | null,
    onDarkCompact: "/brand/logo-mobile-empire-3d-entete.webp" as string | null,
    onLight: "/brand/logo-mobile-empire-bleu.png" as string | null,
    onLightCompact: "/brand/logo-mobile-empire-bleu-horizontal.png" as string | null,
  },

  // --- Couleurs (injectées en variables CSS dans app/layout.tsx) ------------
  // Bleu échantillonné sur le logo (npm run brand:colors : #0684DB), éclairci
  // d'un cran (#1A8FE6, même teinte) pour rester AA sur les cartes et le marine.
  // Le logo ne contient pas d'or : le bronze vient de la charte de la page
  // Facebook et reste la couleur des boutons principaux (complémentaire du bleu). Changer une valeur ici suffit : cartes,
  // bordures, survols et versions atténuées en sont dérivés (app/globals.css).
  // Contraste AA : texte ≥ 4,5:1 sur canvas, surface et navy (tous vérifiés).
  // Charte : ni jaune vif ni rouge, y compris pour les alertes.
  theme: {
    canvas: "#060709", // fond de page (noir)
    surface: "#111318", // cartes (anthracite)
    raised: "#1A1D24", // éléments posés sur une carte
    fg: "#F2EFEA", // texte principal (blanc chaud, s'accorde à l'or)
    muted: "#A9A5A0", // texte secondaire
    gold: "#C8956C", // or / bronze rosé du logo : boutons principaux, logo, détails (7,6:1 sur noir)
    onGold: "#060709", // texte posé sur l'or
    accent: "#1A8FE6", // bleu du logo : liens, états actifs, focus, hexagones (≥ 4,9:1 partout)
    onAccent: "#060709", // texte posé sur le bleu
    navy: "#0C1A3A", // bleu marine : fonds à motif hexagonal
    danger: "#B8A2FF", // alertes et erreurs (lavande, jamais de rouge)
    success: "#3DDBC3", // succès, « en stock » (turquoise)
  },

  // --- Contact ------------------------------------------------------------
  /** Indicatif du Mali ; les numéros locaux ont 8 chiffres. */
  phonePrefix: "223",
  /** WhatsApp de la boutique, confirmé par le client le 30/11/2026 (format international, sans « + » ni espaces). */
  whatsapp: "22363515582",
  /** Numéro principal (appels, barre mobile). */
  phone: "+223 63 51 55 82",
  /**
   * Tous les numéros affichés (pied de page, contact), le principal en premier.
   * TODO client : confirmer le second numéro (73 92 31 35 ou 74 05 86 18).
   */
  phones: ["+223 63 51 55 82", "+223 74 05 86 18"],
  email: "diarraousmane719@gmail.com",
  address: {
    street: "Marché de N'Tabacoro", // fiche du client (30/11/2026)
    district: "N'Tabacoro",
    city: "Bamako",
    country: "ML",
  },
  /** Fiche du client : « Toujours ouvert » en semaine ; dimanche 9 h – 20 h (réponse du 30/11/2026). */
  hours: [
    { days: "Lundi – Samedi", time: "Toujours ouvert" },
    { days: "Dimanche", time: "9 h – 20 h" },
  ],
  /** Itinéraire : lien Apple Maps partagé par le client, et sa position exacte (carte du site). */
  mapUrl: "https://maps.apple/p/DQN2v3ADe0Yw55",
  mapPosition: "12.558590, -7.854281",
  /** Mentions légales (CGV, pied de page), fiche du client du 30/11/2026. */
  legal: { form: "Entreprise individuelle", rccm: "MA.kti.2025.A421", nif: "025054653L" },
  // Facebook : page de la boutique (04/12/2026, migration 38 pour la base) ; pas d'Instagram
  // tant qu'il n'est pas connu (aucune icône). Valeurs affichées : réglages de l'admin.
  social: {
    facebook: "https://www.facebook.com/profile.php?id=100064137578438",
    tiktok: "https://www.tiktok.com/@mobile__empire",
    tiktokHandle: "@mobile__empire",
  },

  // --- Activité -----------------------------------------------------------
  features: {
    services: true, // affiche la section « Nos services » (réparation, SAV…)
    /**
     * Vidéo d'atelier de /reparation (public/photos/videos/atelier-reparation.*). Masquée
     * tant que l'accord du technicien filmé et du client n'est pas noté dans
     * A-FAIRE-AVANT-LANCEMENT.md ; passer à true pour l'afficher.
     */
    workshopVideo: false as boolean,
  },
  // Garantie : propre à chaque produit (1 mois, 3 mois ou aucune selon la fiche du
  // client), écrite dans ses points forts (« Garantie 1 mois », « Sans garantie »).

  // --- Livraison (FCFA) -------------------------------------------------------
  // Fiche du client : livraison par ses propres livreurs, retrait gratuit en boutique.
  delivery: {
    freeFrom: null, // Livraison jamais offerte (réponse du client) : prix selon le quartier, confirmé sur WhatsApp
    pickup: { label: "Retrait en magasin", delay: "Sous 2 h" },
  },
} as const;

export type SiteConfig = typeof siteConfig;

/**
 * Zones de livraison : District de Bamako (communes) puis régions.
 * Frais à 0 : le prix de la livraison dépend du quartier et se confirme sur
 * WhatsApp (réponse du client, 30/11/2026) ; le site n'affiche aucun montant.
 * Kidal, Ménaka et Taoudénit sont désactivées par défaut (souvent non desservies).
 */
export type DeliveryZone = {
  id: string; // identifiant stable (aussi utilisé en base)
  name: string;
  group: "bamako" | "region";
  fee: number;
  delay: string;
  active: boolean;
};

export const deliveryZones: DeliveryZone[] = [
  { id: "bamako-commune-1", name: "Bamako – Commune I", group: "bamako", fee: 0, delay: "24 h", active: true },
  { id: "bamako-commune-2", name: "Bamako – Commune II", group: "bamako", fee: 0, delay: "24 h", active: true },
  { id: "bamako-commune-3", name: "Bamako – Commune III", group: "bamako", fee: 0, delay: "24 h", active: true },
  { id: "bamako-commune-4", name: "Bamako – Commune IV", group: "bamako", fee: 0, delay: "24 h", active: true },
  { id: "bamako-commune-5", name: "Bamako – Commune V", group: "bamako", fee: 0, delay: "24 h", active: true },
  { id: "bamako-commune-6", name: "Bamako – Commune VI", group: "bamako", fee: 0, delay: "24 h", active: true },
  { id: "kayes", name: "Région de Kayes", group: "region", fee: 0, delay: "3 à 5 jours", active: true },
  { id: "koulikoro", name: "Région de Koulikoro", group: "region", fee: 0, delay: "1 à 2 jours", active: true },
  { id: "sikasso", name: "Région de Sikasso", group: "region", fee: 0, delay: "2 à 4 jours", active: true },
  { id: "segou", name: "Région de Ségou", group: "region", fee: 0, delay: "2 à 4 jours", active: true },
  { id: "mopti", name: "Région de Mopti", group: "region", fee: 0, delay: "3 à 5 jours", active: true },
  { id: "tombouctou", name: "Région de Tombouctou", group: "region", fee: 0, delay: "5 à 7 jours", active: true },
  { id: "gao", name: "Région de Gao", group: "region", fee: 0, delay: "5 à 7 jours", active: true },
  { id: "kidal", name: "Région de Kidal", group: "region", fee: 0, delay: "Sur demande", active: false },
  { id: "menaka", name: "Région de Ménaka", group: "region", fee: 0, delay: "Sur demande", active: false },
  { id: "taoudenit", name: "Région de Taoudénit", group: "region", fee: 0, delay: "Sur demande", active: false },
];

/**
 * Modes de paiement. Pas de paiement en ligne : le client choisit son mode,
 * le commerçant lui envoie les instructions par WhatsApp. Pour l'instant,
 * paiement à la livraison uniquement : les autres modes sont prêts mais
 * désactivés, et s'activent dans /admin/parametres (numéros à y saisir). TODO client
 */
export type PaymentMethod = {
  id: "cod" | "orange_money" | "moov_money" | "wave" | "sama_money" | "virement";
  label: string;
  /** Numéro Mobile Money ou coordonnées bancaires du magasin. */
  account: string;
  /** Affiché au client au moment de choisir. */
  instructions: string;
  enabled: boolean;
};

export const paymentMethods: PaymentMethod[] = [
  { id: "cod", label: "Paiement à la livraison", account: "", instructions: "Vous payez en espèces au livreur, après avoir vérifié le colis. À Bamako seulement : en région, paiement par Orange Money après le dépôt du colis, avec la photo du bordereau d'expédition.", enabled: true },
  { id: "orange_money", label: "Orange Money", account: "", instructions: "Régions hors Bamako : paiement par Orange Money après le dépôt du colis ; nous vous envoyons la photo du bordereau d'expédition et le numéro par WhatsApp.", enabled: false },
  { id: "moov_money", label: "Moov Money", account: "", instructions: "Nous vous envoyons le numéro et le montant exact par WhatsApp après confirmation.", enabled: false },
  { id: "wave", label: "Wave", account: "", instructions: "Nous vous envoyons le lien ou le numéro Wave par WhatsApp après confirmation.", enabled: false },
  { id: "sama_money", label: "Sama Money", account: "", instructions: "Nous vous envoyons le numéro et le montant exact par WhatsApp après confirmation.", enabled: false },
  { id: "virement", label: "Virement bancaire", account: "", instructions: "Nous vous envoyons nos coordonnées bancaires par WhatsApp après confirmation.", enabled: false },
];

export const paymentMethodIds = paymentMethods.map((m) => m.id) as [PaymentMethod["id"], ...PaymentMethod["id"][]];
export const paymentLabel = (id: string) => paymentMethods.find((m) => m.id === id)?.label ?? id;

/**
 * Adresse sur une ligne : « Marché de N'Tabacoro, Bamako », ou « N'Tabacoro,
 * près de l'école, Bamako » quand la rue ne cite pas le quartier.
 */
export function formatStoreAddress(a: { street: string; district: string; city: string }) {
  const street = a.street.trim();
  if (street && a.district && street.toLowerCase().includes(a.district.toLowerCase())) return [street, a.city].filter(Boolean).join(", ");
  // Repère après le quartier : première lettre en minuscule (« près de… »), noms propres intacts
  const after = street ? street.charAt(0).toLowerCase() + street.slice(1) : "";
  return [a.district, after, a.city].filter(Boolean).join(", ");
}

export const storeAddress = formatStoreAddress(siteConfig.address);

/** Itinéraire vers le magasin : lien Apple Maps du client. */
export const directionsUrl = siteConfig.mapUrl;

/** « +223 63 51 55 82 » → « tel:+22363515582 » */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
