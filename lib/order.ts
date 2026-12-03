import { paymentLabel, type DeliveryZone, type PaymentMethod } from "@/config/site";
import { formatMlPhoneIntl } from "./phone";
import { formatPrice } from "./utils";

export type DeliveryMode = "home" | "pickup";

/**
 * Frais de livraison : ceux de la zone, offerts au-delà du seuil ; retrait
 * gratuit. Calcul d'AFFICHAGE : le montant facturé est recalculé en base
 * (place_order) à partir des zones et réglages enregistrés.
 */
export function deliveryFee(
  mode: DeliveryMode,
  zone: Pick<DeliveryZone, "fee"> | undefined,
  subtotal: number,
  freeFrom: number | null,
  /** Le panier contient un produit à livraison offerte. */
  offered = false,
) {
  if (mode === "pickup" || !zone || offered) return 0;
  if (freeFrom != null && subtotal >= freeFrom) return 0;
  return zone.fee;
}

export type OrderLine = { name: string; variant?: string; qty: number; price: number };
export type OrderCustomer = {
  name: string;
  phone: string; // 8 chiffres
  region: string; // nom de la zone (« Bamako – Commune IV »)
  city: string;
  address: string;
  note?: string;
  /** Consignes pour le livreur et position partagée (facultatives). */
  instructions?: string;
  position?: { lat: number; lng: number } | null;
};

/** Message WhatsApp récapitulatif envoyé au magasin. */
export function orderWhatsappMessage({
  number,
  lines,
  customer,
  delivery,
  payment,
  subtotal,
  discount = 0,
  promoCode,
  fee,
  pickup = false,
  paymentNote,
  notice,
}: {
  number?: string;
  lines: OrderLine[];
  customer: OrderCustomer;
  delivery: string;
  payment: PaymentMethod["id"];
  subtotal: number;
  discount?: number;
  promoCode?: string | null;
  fee: number;
  /** Retrait en magasin (gratuit) ; sinon livraison, au prix confirmé sur WhatsApp. */
  pickup?: boolean;
  /** Libellé du paiement à la place de celui du mode (ex. Orange Money après dépôt, en région). */
  paymentNote?: string;
  /** Phrase ajoutée sous le paiement (ex. conditions des commandes en région). */
  notice?: string;
}) {
  const rows = lines.map((l) => `• ${l.qty} × ${l.name}${l.variant ? ` (${l.variant})` : ""} : ${formatPrice(l.price * l.qty)}`);
  return [
    `Bonjour, je souhaite passer commande${number ? ` (n° ${number})` : ""} :`,
    "",
    ...rows,
    "",
    `Sous-total : ${formatPrice(subtotal)}`,
    ...(discount > 0 ? [`Code promo${promoCode ? ` ${promoCode}` : ""} : −${formatPrice(discount)}`] : []),
    // Livraison jamais offerte : sans frais enregistrés, le prix se confirme sur WhatsApp
    `${pickup ? "Retrait" : "Livraison"} (${delivery}) : ${fee ? formatPrice(fee) : pickup ? "gratuit" : "prix selon le quartier, à confirmer"}`,
    `${fee || pickup ? "Total" : "Total hors livraison"} : ${formatPrice(subtotal - discount + fee)}`,
    `Paiement : ${paymentNote ?? paymentLabel(payment)}`,
    ...(notice ? [notice] : []),
    "",
    `Nom : ${customer.name}`,
    `Téléphone : ${formatMlPhoneIntl(customer.phone)}`,
    `Adresse : ${[customer.address, customer.city, customer.region].filter(Boolean).join(", ")}`,
    ...(customer.instructions ? [`Consignes livreur : ${customer.instructions}`] : []),
    ...(customer.position ? [`Position : https://www.google.com/maps/search/?api=1&query=${customer.position.lat},${customer.position.lng}`] : []),
    ...(customer.note ? [`Note : ${customer.note}`] : []),
  ].join("\n");
}
