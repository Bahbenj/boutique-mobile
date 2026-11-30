import { z } from "zod";
import { paymentMethodIds } from "@/config/site";
import { parseLatLng } from "@/lib/store-info";
import { SLUG_RE } from "./schema";

/**
 * Schémas des paramètres (livraison, paiement) et des avis clients.
 * Partagés navigateur / serveur : le formulaire affiche les erreurs, le
 * serveur revalide TOUJOURS avant d'écrire.
 */

const fcfa = (label: string) =>
  z
    .number({ error: `${label} : montant invalide (nombre entier en FCFA).` })
    .int(`${label} : le franc CFA n'a pas de décimales.`)
    .min(0, `${label} : montant invalide.`)
    .max(10_000_000, `${label} : montant trop élevé.`);

// --- Livraison ---------------------------------------------------------------

export const zoneSchema = z.object({
  id: z.string().trim().regex(SLUG_RE, "Identifiant invalide.").max(60),
  name: z.string().trim().min(2, "Nom requis.").max(80, "80 caractères maximum."),
  zone_group: z.enum(["bamako", "region"]),
  fee: fcfa("Frais"),
  delay: z.string().trim().max(40, "40 caractères maximum."),
  is_active: z.boolean(),
  /** Zone ajoutée dans l'admin (pas encore en base). */
  isNew: z.boolean().optional(),
});

export const deliverySchema = z
  .object({
    free_from: fcfa("Livraison offerte dès").nullable(),
    pickup: z.object({
      enabled: z.boolean(),
      label: z.string().trim().min(2, "Libellé requis.").max(60),
      delay: z.string().trim().max(40),
    }),
    zones: z.array(zoneSchema).min(1).max(200),
  })
  .refine((d) => d.pickup.enabled || d.zones.some((z) => z.is_active), {
    message: "Activez au moins une zone de livraison ou le retrait en magasin.",
    path: ["zones"],
  })
  .refine((d) => new Set(d.zones.map((z) => z.id)).size === d.zones.length, {
    message: "Deux zones portent le même nom.",
    path: ["zones"],
  });

export type DeliveryInput = z.input<typeof deliverySchema>;
export type ZoneInput = z.input<typeof zoneSchema>;

// --- Paiement ------------------------------------------------------------------

export const paymentMethodSchema = z.object({
  id: z.enum(paymentMethodIds),
  label: z.string().trim().min(2, "Libellé requis.").max(60),
  account: z.string().trim().max(120, "120 caractères maximum."),
  instructions: z.string().trim().max(300, "300 caractères maximum."),
  enabled: z.boolean(),
});

/** Paiement mobile : un numéro est indispensable, et jamais celui d'exemple (+223 70 00 00 00…). */
const MOBILE_MONEY = new Set(["orange_money", "moov_money", "wave", "sama_money"]);
export const isExampleAccount = (account: string) => /^(00)?(223)?[67]0{7}$/.test(account.replace(/\D/g, ""));

export const paymentSchema = z
  .object({ methods: z.array(paymentMethodSchema).min(1).max(20) })
  .superRefine((p, ctx) =>
    p.methods.forEach((m, i) => {
      if (!m.enabled || !MOBILE_MONEY.has(m.id)) return;
      if (!m.account.trim() || isExampleAccount(m.account)) {
        ctx.addIssue({ code: "custom", path: ["methods", i, "account"], message: `${m.label} : saisissez votre vrai numéro avant d'activer ce mode.` });
      }
    }),
  )
  .refine((p) => p.methods.some((m) => m.enabled), { message: "Activez au moins un mode de paiement.", path: ["methods"] })
  .refine((p) => new Set(p.methods.map((m) => m.id)).size === p.methods.length, { message: "Mode de paiement en double.", path: ["methods"] });

export type PaymentInput = z.input<typeof paymentSchema>;

// --- Avis clients ----------------------------------------------------------------

export const reviewSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Nom requis.").max(60, "60 caractères maximum."),
  city: z.string().trim().max(60, "60 caractères maximum."),
  rating: z.number().int().min(1, "Note de 1 à 5.").max(5, "Note de 1 à 5."),
  text: z.string().trim().min(5, "Texte de l'avis requis.").max(600, "600 caractères maximum."),
  product: z
    .string()
    .trim()
    .max(80, "80 caractères maximum.")
    .transform((v) => v || null),
  is_published: z.boolean(),
});

export type ReviewInput = z.input<typeof reviewSchema>;

export type DbReview = {
  id: string;
  name: string;
  city: string;
  rating: number;
  text: string;
  product: string | null;
  is_published: boolean;
  position: number;
  created_at: string;
};

// --- Infos de la boutique (clé « store ») -------------------------------------------

/** 8 chiffres maliens, avec ou sans +223. */
const mlPhone = (message: string) =>
  z
    .string()
    .trim()
    .transform((s) => s.replace(/\D/g, "").replace(/^(00)?223(?=\d{8}$)/, ""))
    .pipe(z.string().regex(/^[2-9]\d{7}$/, message));

const optionalUrl = (hosts: RegExp, message: string) =>
  z
    .string()
    .trim()
    .max(300, "Lien trop long.")
    .refine((s) => !s || (/^https:\/\//.test(s) && hosts.test(new URL(s).hostname)), message);

export const storeSchema = z.object({
  whatsapp: mlPhone("Numéro WhatsApp : 8 chiffres, ex. 63 51 55 82."),
  phone: mlPhone("Téléphone : 8 chiffres, ex. 63 51 55 82."),
  phone2: z.union([z.literal(""), mlPhone("Second numéro : 8 chiffres, ou laissez vide.")]),
  email: z.union([z.literal(""), z.email("Adresse e-mail invalide.").max(120)]),
  street: z.string().trim().max(120, "120 caractères maximum."),
  district: z.string().trim().min(2, "Indiquez le quartier.").max(80),
  city: z.string().trim().min(2, "Indiquez la ville.").max(80),
  map_url: optionalUrl(
    /(^|\.)(google\.[a-z.]+|goo\.gl|maps\.app\.goo\.gl|maps\.apple|maps\.apple\.com)$/i,
    "Collez le lien « Partager » de Google Maps (https://maps.app.goo.gl/…) ou d'Apple Plans (https://maps.apple/…).",
  ),
  map_position: z
    .string()
    .trim()
    .max(60)
    .refine((s) => !s || parseLatLng(s) !== null, "Position : latitude, longitude (ex. 12.6031, -7.9177)."),
  legal_form: z.string().trim().max(80, "80 caractères maximum."),
  rccm: z.string().trim().max(60, "60 caractères maximum."),
  nif: z.string().trim().max(40, "40 caractères maximum."),
  hours: z
    .array(z.object({ days: z.string().trim().min(2, "Jours ?").max(40), time: z.string().trim().min(2, "Heures ?").max(40) }))
    .min(1, "Ajoutez au moins une ligne d'horaires.")
    .max(7),
  facebook: optionalUrl(/(^|\.)(facebook\.com|fb\.com|fb\.me)$/i, "Lien Facebook invalide (https://www.facebook.com/…)."),
  tiktok: optionalUrl(/(^|\.)tiktok\.com$/i, "Lien TikTok invalide (https://www.tiktok.com/@…)."),
  instagram: optionalUrl(/(^|\.)instagram\.com$/i, "Lien Instagram invalide (https://www.instagram.com/…)."),
});

export type StoreInput = z.input<typeof storeSchema>;

// --- Bandeau d'annonce (clé « announcement ») ---------------------------------------

export const announcementSchema = z
  .object({
    enabled: z.boolean(),
    text: z.string().trim().max(120, "120 caractères maximum : le bandeau tient sur une ligne."),
    link: z
      .string()
      .trim()
      .max(300)
      .refine((s) => !s || /^\/[\w\-/#?=&%.]*$/.test(s) || /^https:\/\/\S+$/.test(s), "Lien : une page du site (ex. /boutique) ou une adresse https://…"),
  })
  .refine((d) => !d.enabled || d.text.length > 0, { path: ["text"], message: "Écrivez le message à afficher." });

export type AnnouncementInput = z.input<typeof announcementSchema>;

// --- Mode maintenance (clé « maintenance ») -------------------------------------------

export const maintenanceSchema = z.object({
  enabled: z.boolean(),
  message: z.string().trim().max(160, "160 caractères maximum."),
});

export type MaintenanceInput = z.input<typeof maintenanceSchema>;
