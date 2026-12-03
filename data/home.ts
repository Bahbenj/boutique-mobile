/**
 * Contenu éditorial (accueil, page Réparation). Hero : vitrines des produits vendus
 * (`node scripts/photos-accueil.mjs`) et logo ; seule la photo d'atelier vient
 * d'Unsplash (sans marque), en attendant les photos du magasin (public/photos, voir
 * son README). Jamais d'image d'un produit que la boutique ne vend pas, ni depuis Facebook.
 */
import { siteConfig, type DeliveryZone, type PaymentMethod } from "@/config/site";

export const unsplash = (id: string, w = 1600) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;

export type HeroScene = {
  label: string; // badge en haut à gauche
  title: string; // grand titre (court : ≤ 9 caractères pour tenir à 360px)
  text: string;
  image: string;
  alt: string;
  /** Cadrage de l'image sur mobile (object-position), pour une photo plein écran. */
  focus?: string;
  /**
   * Vitrine : image entière (jamais rognée) dans un cadre de cette couleur, au-dessus
   * du texte sur mobile, à droite sur ordinateur. Sans `frame` : photo plein écran.
   */
  frame?: string;
};

export const heroScenes: HeroScene[] = [
  {
    label: "Téléphones",
    title: "Nouveau.",
    text: "Samsung, Tecno et bien d'autres : trouvez votre prochain smartphone chez nous.",
    image: "/photos/accueil/vitrine-telephones.webp",
    alt: "Samsung Galaxy A17, Galaxy A07, Tecno Pop 20 et Galaxy Z Fold 8",
    frame: "#ffffff",
  },
  {
    label: "Accessoires",
    title: "Équipé.",
    text: "Écouteurs, casques, montres connectées, chargeurs : tout ce qu'il faut à votre téléphone.",
    image: "/photos/accueil/vitrine-accessoires.webp",
    alt: "Casque Bluetooth Super Bass noir et orange, station de charge 3 en 1",
    frame: "#ffffff",
  },
  {
    label: "Atelier",
    title: "Réparé.",
    text: "Écran cassé, téléphone bloqué ? Apportez-le-nous, on s'en occupe.",
    image: unsplash("1581092921461-eab62e97a780", 2000),
    alt: "Technicien réparant un smartphone sous une lampe",
    focus: "50% 45%",
  },
  {
    label: "Livraison",
    title: "Livré.",
    text: "Commandez en ligne, nous livrons partout au Mali. Vous payez à la réception.",
    image: "/brand/logo-mobile-empire-3d.jpg",
    alt: "Logo Mobile Empire, smartphone repair & E-commerce",
    frame: "#060606",
  },
];

// --- Services (accueil #services et page /reparation) ---------------------------

export type ServiceIcon = "repair" | "flash" | "unlock" | "transfer" | "setup" | "shop";
export type Service = { icon: ServiceIcon; title: string; text: string };

/** D'après la page Facebook. TODO client : valider les libellés et conditions. */
export const services: Service[] = [
  { icon: "repair", title: "Réparation", text: "Écran, vitre, micro-soudure, remplacement par kit." },
  { icon: "flash", title: "Flashage et décodage", text: "Remise à neuf du système de votre téléphone." },
  {
    icon: "unlock",
    title: "Déblocage",
    // Formulation imposée : jamais « bypass », « supprimer le FRP » ni « MDM » (voir AGENTS.md)
    text: "Déblocage de votre propre appareil (compte oublié, verrouillage d'entreprise) sur présentation d'une preuve d'achat ou de propriété. Nous nous réservons le droit de refuser une demande.",
  },
  { icon: "transfer", title: "Transfert de données", text: "Contacts, photos, applications : tout passe sur votre nouveau téléphone." },
  { icon: "setup", title: "Aide à la configuration", text: "Comptes, WhatsApp, réglages : on vous aide à bien démarrer." },
  { icon: "shop", title: "Coques, écouteurs et gadgets", text: "Tout pour protéger et équiper votre téléphone, en magasin et en ligne." },
];

/** Points forts du service après-vente (encadré mis en avant). */
export const afterSalesPoints = [
  "Un interlocuteur joignable sur WhatsApp, même après l'achat",
  "Un devis avant toute réparation",
  "Un suivi de votre téléphone jusqu'à ce qu'il fonctionne",
];

/** Parcours de réparation, page /reparation. */
export const repairSteps = [
  { title: "Diagnostic", text: "Apportez votre téléphone ou décrivez la panne sur WhatsApp, photo à l'appui." },
  { title: "Devis", text: "Nous vous annonçons le prix avant d'intervenir. Vous décidez." },
  { title: "Réparation", text: "Votre téléphone est réparé et vérifié avec vous à la remise." },
];

/**
 * Vidéos de réparation (page /reparation). Vide pour l'instant : la section
 * affiche un emplacement réservé et renvoie vers TikTok. TODO client : déposer
 * les vidéos (MP4, 720p, quelques Mo) dans public/photos/videos/ avec une
 * image d'aperçu, puis les ajouter ici.
 */
export type RepairVideo = { title: string; src: string; poster: string };
export const repairVideos: RepairVideo[] = [];

export const repairImage = {
  src: unsplash("1581092921461-eab62e97a780", 1400),
  alt: "Technicien réparant un smartphone sous une lampe",
};

// --- Comment commander ------------------------------------------------------

/** Seul le paiement à la livraison est proposé (réglage admin ou config). */
export const isOnlyCod = (payments: Pick<PaymentMethod, "id">[]) => payments.every((m) => m.id === "cod");

export function buildOrderSteps(payments: Pick<PaymentMethod, "id">[]) {
  return [
    {
      title: "Choisissez",
      text: "Ajoutez votre téléphone au panier et laissez votre nom, numéro et adresse. Aucun paiement en ligne.",
    },
    {
      title: "On vous appelle",
      text: "Un conseiller confirme la commande, la couleur et l'adresse par téléphone ou WhatsApp, en général dans l'heure.",
    },
    {
      title: "Payez à la réception",
      // Fiche du client : pas de paiement à la livraison dans les régions
      text: isOnlyCod(payments)
        ? "À Bamako, le livreur vous remet le colis : vous vérifiez, puis vous payez en espèces. En région : Orange Money après le dépôt du colis."
        : "À Bamako, le livreur vous remet le colis : vous vérifiez, puis vous payez en espèces. Ou réglez par Mobile Money.",
    },
  ];
}

// --- Avis clients -----------------------------------------------------------

export type Review = { name: string; city: string; text: string; rating: number; product?: string };

/**
 * Les avis se gèrent dans /admin/avis (table public.reviews). Aucun avis
 * d'exemple : la section reste masquée tant qu'aucun vrai avis n'est publié.
 */
export const reviewRequestMessage = "Bonjour Mobile Empire, je souhaite laisser un avis sur mon achat / ma réparation : …";

// --- FAQ --------------------------------------------------------------------

export type Faq = { q: string; a: string };

/**
 * Réglages dont dépendent la FAQ et les étapes de commande : ceux de l'admin
 * (lib/storefront.ts → getCheckoutSettings), ou par défaut config/site.ts.
 */
export type ShopTerms = {
  zones: Pick<DeliveryZone, "group" | "fee">[]; // zones actives
  payments: Pick<PaymentMethod, "id">[]; // modes activés
  freeFrom: number | null;
  pickup: { enabled: boolean };
};

// Fiche de suivi du client : livraison jamais gratuite, aucun montant affiché
function deliveryAnswer({ zones, pickup }: ShopTerms) {
  return [
    zones.length
      ? "Oui, dans tout le Mali, par nos propres livreurs. Livraison payante, le prix dépend de votre quartier, confirmé avec vous sur WhatsApp avant l'envoi."
      : "La livraison est momentanément suspendue.",
    pickup.enabled ? `Le retrait au magasin de ${siteConfig.address.district} est gratuit.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** TODO client : valider la politique de retour (7 jours) et les délais. */
export function buildFaqs(terms: ShopTerms): Faq[] {
  return [
    {
      q: "Comment puis-je payer ?",
      // Fiche du client : paiement à la livraison accepté, sauf dans les régions
      a: isOnlyCod(terms.payments)
        ? "Vous ne payez rien en ligne. À Bamako, vous payez en espèces à la livraison, après avoir vérifié le téléphone devant le livreur. En région, pas de paiement à la livraison : vous payez par Orange Money après le dépôt du colis, et nous vous envoyons la photo du bordereau d'expédition."
        : "Vous ne payez rien en ligne. Au choix : en espèces à la livraison à Bamako (vous vérifiez le téléphone devant le livreur, puis vous payez), ou par Mobile Money : nous vous envoyons les instructions par WhatsApp après confirmation. En région, pas de paiement à la livraison : vous payez par Orange Money après le dépôt du colis, et nous vous envoyons la photo du bordereau d'expédition.",
    },
    { q: "Livrez-vous partout au Mali ?", a: deliveryAnswer(terms) },
    {
      q: "Que comprend le service après-vente ?",
      a: "Après l'achat, vous gardez un interlocuteur sur WhatsApp. Réparation, flashage, déblocage, transfert de données, aide à la configuration : nous nous occupons de votre téléphone, avec un devis avant toute intervention.",
    },
    {
      q: "Reprenez-vous mon ancien téléphone ?",
      a: "Oui. Apportez-le en magasin : nous l'estimons sur place et le montant est déduit du prix de votre nouveau téléphone.",
    },
    {
      // Fiche de suivi : 24 h pour les accessoires et l'occasion ; délai des smartphones neufs à confirmer (TODO client)
      q: "Puis-je échanger ou retourner un produit ?",
      a: "Accessoires et téléphones d'occasion : garantie et retour sous 24 h, produit dans son état d'origine. Pour un smartphone neuf, sa garantie est indiquée sur sa fiche : contactez-nous sur WhatsApp pour un échange.",
    },
  ];
}
