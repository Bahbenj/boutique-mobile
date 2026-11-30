/**
 * Tarifs de réparation (page /reparation et aide au devis dans l'admin).
 * Source : fiche remplie par le client le 30 novembre 2026, partie 4
 * (reference-client/Mobile_Empire_fiche_a_remplir.pdf, hors du dépôt).
 * Prix indicatifs en FCFA : le prix exact dépend du modèle et se confirme
 * par un devis avant toute intervention. Ne rien ajouter que le client n'a pas écrit.
 */
import { formatAmount, formatPrice } from "@/lib/utils";

export type RepairPrice = {
  service: string;
  /** Prix « à partir de » ; `max` absent ou égal = prix unique. */
  min: number;
  max?: number;
  /** Délai annoncé par le client. */
  delay: string;
  /** Garantie sur la réparation, telle qu'écrite par le client. */
  warranty: string;
};

export const repairPrices: RepairPrice[] = [
  { service: "Remplacement d'écran", min: 10_000, max: 90_000, delay: "2 h", warranty: "Selon le modèle" },
  { service: "Remplacement de batterie", min: 5_000, max: 7_000, delay: "30 min", warranty: "Sans garantie" },
  { service: "Connecteur de charge", min: 1_000, max: 3_000, delay: "30 min", warranty: "Sans garantie" },
  { service: "Haut-parleur ou micro", min: 1_000, max: 2_500, delay: "15 min", warranty: "Sans garantie" },
  { service: "Caméra", min: 7_000, max: 10_000, delay: "15 min", warranty: "Sans garantie" },
  { service: "Vitre arrière", min: 3_000, max: 10_000, delay: "45 min", warranty: "Sans garantie" },
  { service: "Téléphone tombé dans l'eau", min: 5_000, max: 15_000, delay: "Selon le diagnostic", warranty: "Sans garantie" },
  { service: "Déblocage ou logiciel", min: 2_000, max: 25_000, delay: "5 min à 3 jours", warranty: "Avec garantie" },
  { service: "Transfert ou sauvegarde de données", min: 2_000, delay: "Selon les données", warranty: "Avec garantie" },
];

/** « 10 000 à 90 000 FCFA » ou « 2 000 FCFA ». */
export const repairPriceLabel = (p: Pick<RepairPrice, "min" | "max">) =>
  p.max && p.max > p.min ? `${formatAmount(p.min)} à ${formatPrice(p.max)}` : formatPrice(p.min);

/** Marques et appareils réparés (fiche du client). */
export const repairBrands = ["Tecno", "Samsung", "Itel", "iPhone", "Redmi", "Xiaomi", "Tablettes", "Téléphones à touches"];

/**
 * Diagnostic : 2 000 FCFA selon la fiche. TODO client : préciser s'il est
 * déduit du prix de la réparation (ne rien promettre d'ici là).
 */
export const repairDiagnosticPrice = 2_000;

/** Autres réponses de la fiche du client. */
export const repairFacts = [
  "Pièces d'origine et pièces compatibles",
  "Réparation sur place, possible le jour même",
  `Diagnostic : ${formatPrice(repairDiagnosticPrice)}`,
];
