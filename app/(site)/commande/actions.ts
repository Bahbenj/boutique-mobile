"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { paymentMethodIds } from "@/config/site";
import { CATALOG_TAG } from "@/lib/catalog";
import { normalizeMlPhone } from "@/lib/phone";
import { requestKey } from "@/lib/request-key";
import type { AppliedCode } from "@/lib/promo-shared";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { MAINTENANCE_TITLE } from "@/lib/store-info";
import { getCheckoutSettings, getStoreSettings } from "@/lib/storefront";
import { verifyTurnstile } from "@/lib/turnstile";

/**
 * Enregistre une commande. Le navigateur n'envoie que des identifiants et des
 * quantités : prix, frais de livraison et disponibilité sont recalculés en base
 * par place_order (prix relus, stock décrémenté atomiquement, zone et mode de
 * paiement vérifiés), avec la session du client. Anti-doublon : place_order_once
 * (clé d'idempotence, migration 30).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const orderSchema = z.object({
  /**
   * Clé d'anti-doublon tirée par le navigateur pour cette tentative, renvoyée à chaque
   * nouvel essai : place_order_once renvoie la commande déjà créée au lieu d'en créer une 2e.
   * Facultative seulement pour une page ouverte avant la mise à jour du site.
   */
  idempotency_key: z.uuid().optional(),
  customer: z.object({
    name: z.string().trim().min(3).max(80),
    phone: z.string().max(30),
    zone_id: z.string().max(60).optional(),
    city: z.string().trim().max(80),
    address: z.string().trim().max(200),
    note: z.string().trim().max(500).optional(),
    promo_code: z.string().trim().max(30).optional(),
    /** Copiés dans la commande après sa création (set_order_delivery_details, migration 25). */
    instructions: z.string().trim().max(300).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  }),
  items: z
    .array(
      z.object({
        product_id: z.string().max(60),
        qty: z.number().int().min(1).max(20),
        color: z.string().max(40).optional(),
        storage: z.string().max(30).optional(),
      }),
    )
    .min(1)
    .max(30),
  delivery: z.enum(["home", "pickup"]),
  payment: z.enum(paymentMethodIds),
  /** Champ piège invisible : rempli uniquement par les robots. */
  website: z.string().max(0).optional(),
  /** Jeton Cloudflare Turnstile (si activé), vérifié côté serveur avant tout enregistrement. */
  turnstile: z.string().max(2048).optional(),
  /** Enregistrer zone, quartier et adresse (et nom / téléphone s'ils manquent) dans le profil. */
  save_address: z.boolean().optional(),
  /** Ajouter l'adresse saisie au carnet du client (10 au plus). */
  save_to_book: z.boolean().optional(),
  address_label: z.string().trim().max(40).optional(),
});

export type PlaceOrderInput = z.input<typeof orderSchema>;

export type PlacedLine = { name: string; variant?: string; qty: number; price: number };

export type PlaceOrderResult =
  | { ok: true; number: string; subtotal: number; discount: number; promoCode: string | null; fee: number; total: number; region: string; lines: PlacedLine[] }
  /** fallback : enregistrement impossible (base absente ou injoignable) → envoi WhatsApp sans numéro ;
   *  needsLogin : session expirée ou absente → page de connexion, retour à la commande */
  | { ok: false; error: string; fallback?: boolean; needsLogin?: boolean };

const messages: Record<string, string> = {
  invalid_items: "Votre panier est vide ou trop grand.",
  invalid_qty: "Une quantité est invalide.",
  product_unavailable: "Un produit de votre panier n'est plus disponible. Retirez-le puis réessayez.",
  invalid_variant: "Une couleur ou une capacité n'est plus proposée. Retirez le produit puis ajoutez-le à nouveau.",
  insufficient_stock: "Stock insuffisant",
  invalid_delivery: "Ce mode de livraison n'est plus proposé.",
  invalid_zone: "Cette zone de livraison n'est plus desservie. Choisissez-en une autre.",
  invalid_payment: "Ce mode de paiement n'est plus proposé. Choisissez-en un autre.",
  promo_code_invalid: "Ce code promo n'existe pas ou n'est plus valable. Retirez-le pour commander.",
  promo_code_expired: "Ce code promo a expiré. Retirez-le pour commander.",
  promo_code_used_up: "Ce code promo a déjà été utilisé le nombre de fois prévu. Retirez-le pour commander.",
  promo_code_min_order: "Le montant minimum pour ce code promo n'est pas atteint.",
  account_suspended: "Ce compte est suspendu. Pour en savoir plus, écrivez-nous sur WhatsApp.",
  too_many_orders: "Vous avez passé plusieurs commandes en peu de temps. Pour une commande de plus, réessayez dans une heure ou écrivez-nous sur WhatsApp.",
  region_whatsapp_only:
    "Pour les régions, la commande se termine sur WhatsApp : vous payez par Orange Money après le dépôt de votre colis, et nous vous envoyons la photo du bordereau d'expédition.",
  cod_not_in_region:
    "Le paiement à la livraison n'est pas proposé en région : vous payez par Orange Money après le dépôt du colis. Finissez votre commande sur WhatsApp.",
  price_on_request: "Un produit de votre panier se commande sur WhatsApp (prix selon le modèle ou sur demande). Retirez-le du panier puis réessayez.",
  store_closed: `${MAINTENANCE_TITLE} : les commandes en ligne sont suspendues. Votre panier est gardé, réessayez plus tard ou écrivez-nous sur WhatsApp.`,
  email_not_confirmed: "Confirmez d'abord votre adresse e-mail : ouvrez le lien reçu par e-mail, puis validez à nouveau.",
};

export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Certaines informations de la commande sont invalides." };
  const { idempotency_key, customer, items, delivery, payment, website, turnstile, save_address, save_to_book, address_label } = parsed.data;
  if (website) return { ok: false, error: "Commande refusée." };

  const phone = normalizeMlPhone(customer.phone);
  if (!phone) return { ok: false, error: "Numéro malien invalide : 8 chiffres, ex. 76 12 34 56." };
  if (delivery === "home" && !customer.zone_id) return { ok: false, error: "Choisissez votre zone de livraison." };

  // Catalogue de secours (identifiants non uuid) ou base non configurée : rien à enregistrer
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY || items.some((i) => !UUID.test(i.product_id))) {
    return { ok: false, fallback: true, error: "Commande transmise par WhatsApp uniquement." };
  }

  // Compte client obligatoire : la session est relue ici, et place_order revérifie auth.uid()
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return { ok: false, needsLogin: true, error: "Connectez-vous pour valider votre commande : votre panier est gardé." };

  // Mode maintenance : refus immédiat (la base refuse aussi : déclencheur orders_maintenance_guard)
  if ((await getStoreSettings()).maintenance) return { ok: false, error: messages.store_closed };

  // Régions : jamais de commande en ligne (paiement Orange Money après le dépôt du colis, sur WhatsApp)
  if (delivery === "home" && (await getCheckoutSettings()).zones.find((zn) => zn.id === customer.zone_id)?.group === "region") {
    return { ok: false, error: messages.region_whatsapp_only };
  }

  // Anti-robot (Cloudflare Turnstile, si configuré). Cloudflare injoignable : envoi WhatsApp
  // seul, sans rien enregistrer ni réserver de stock (la vente n'est pas perdue).
  const human = await verifyTurnstile(turnstile, "order");
  if (!human.ok) return human.unreachable ? { ok: false, fallback: true, error: human.error } : { ok: false, error: human.error };

  // Code promo : d'abord la vérification limitée en essais (anti-devinette), puis place_order revérifie tout
  if (customer.promo_code) {
    const check = await verifyCode(customer.promo_code, { tolerant: true });
    if (!check.ok) return { ok: false, error: `${check.error} Retirez le code pour commander sans remise.` };
  }

  try {
    // Session du client (rôle authenticated) : plus jamais la clé de service pour commander.
    // place_order reçoit exactement les mêmes champs qu'avant (consignes et position à part).
    const { instructions, lat, lng, ...orderCustomer } = customer;
    const args = {
      p_customer: { ...orderCustomer, phone },
      p_items: items.map((i) => ({ product_id: i.product_id, qty: i.qty, color: i.color ?? "", storage: i.storage ?? "" })),
      p_delivery: delivery,
      p_payment: payment,
    };
    // Anti-doublon (migration 30) ; base pas encore à jour (fonction absente) : place_order comme avant
    let { data, error } = idempotency_key
      ? await supabase.rpc("place_order_once", { p_key: idempotency_key, ...args })
      : await supabase.rpc("place_order", args);
    if (error && idempotency_key && (error.code === "PGRST202" || /place_order_once/.test(error.message))) {
      console.error("[commande] place_order_once absente (migration 30) : commande sans anti-doublon");
      ({ data, error } = await supabase.rpc("place_order", args));
    }

    if (error) {
      if (error.message.includes("not_authenticated")) {
        return { ok: false, needsLogin: true, error: "Votre session a expiré. Reconnectez-vous : votre panier est gardé." };
      }
      const code = Object.keys(messages).find((k) => error.message.includes(k));
      if (code) {
        const detail =
          code === "insufficient_stock"
            ? error.details
              ? ` pour « ${error.details} ».`
              : "."
            : code === "promo_code_min_order" && error.details
              ? ` (${new Intl.NumberFormat("fr-FR").format(Number(error.details))} FCFA d'articles au moins).`
              : "";
        return { ok: false, error: messages[code] + detail };
      }
      console.error("[commande] place_order a échoué", { code: error.code, message: error.message });
      return { ok: false, fallback: true, error: "Enregistrement impossible pour le moment." };
    }

    const placed = (Array.isArray(data) ? data[0] : data) as { order_id: string; order_number: string; replayed?: boolean } | undefined;
    if (!placed) return { ok: false, fallback: true, error: "Enregistrement impossible pour le moment." };
    // Commande déjà enregistrée avec cette clé (double clic, nouvel essai) : on renvoie son
    // récapitulatif sans refaire les écritures annexes (consignes, carnet, profil)
    const replayed = placed.replayed === true;

    // Récapitulatif tel qu'enregistré (prix et frais recalculés en base)
    const { data: order } = await supabase
      .from("orders")
      .select("*") // colonnes promo_code et discount absentes avant la migration 17 : lues si présentes
      .eq("id", placed.order_id)
      .single();

    updateTag(CATALOG_TAG); // le stock a changé

    // Consignes et position : copiées dans SA commande, une fois (le carnet peut changer ensuite)
    const hasPosition = lat != null && lng != null;
    if (!replayed && delivery === "home" && (instructions || hasPosition)) {
      const { error: detailsError } = await supabase.rpc("set_order_delivery_details", {
        p_order: placed.order_id,
        p_instructions: instructions ?? "",
        p_lat: hasPosition ? lat : null,
        p_lng: hasPosition ? lng : null,
      });
      if (detailsError) console.error("[commande] consignes non copiées dans la commande", detailsError.message);
    }

    // Carnet d'adresses : nouvelle adresse saisie à la commande
    if (!replayed && save_to_book && delivery === "home" && customer.zone_id) {
      const { error: bookError } = await supabase.from("customer_addresses").insert({
        label: address_label ?? "",
        recipient_name: customer.name,
        phone,
        zone_id: customer.zone_id,
        city: customer.city,
        address: customer.address,
        instructions: instructions ?? "",
        lat: hasPosition ? lat : null,
        lng: hasPosition ? lng : null,
        is_default: false,
      });
      if (bookError) console.error("[commande] adresse non ajoutée au carnet", bookError.message);
    }

    // Profil du client : seulement ses propres champs (RLS + droits par colonne)
    if (!replayed && save_address) {
      const { data: profile } = await supabase.from("profiles").select("full_name, phone").eq("id", auth.claims.sub).maybeSingle();
      const { error: profileError } = await supabase
        .from("profiles")
        .update({
          ...(delivery === "home" ? { zone_id: customer.zone_id ?? null, address: customer.address } : {}),
          city: customer.city,
          ...(profile && !profile.phone ? { phone } : {}),
          ...(profile && (profile.full_name ?? "").trim().length < 2 ? { full_name: customer.name } : {}),
        })
        .eq("id", auth.claims.sub);
      if (profileError) console.error("[commande] adresse non enregistrée dans le profil", profileError.message);
    }

    const lines = ((order?.items ?? []) as { name: string; color: string | null; storage: string | null; qty: number; price: number }[]).map(
      (l) => ({ name: l.name, variant: [l.color, l.storage].filter(Boolean).join(" · ") || undefined, qty: l.qty, price: Number(l.price) }),
    );
    return {
      ok: true,
      number: placed.order_number,
      subtotal: Number(order?.subtotal ?? 0),
      discount: Number(order?.discount ?? 0),
      promoCode: order?.promo_code ?? null,
      fee: Number(order?.delivery_fee ?? 0),
      total: Number(order?.total ?? 0),
      region: order?.region ?? "",
      lines,
    };
  } catch (err) {
    console.error("[commande] Supabase injoignable", err);
    return { ok: false, fallback: true, error: "Enregistrement impossible pour le moment." };
  }
}

// --- Code promo saisi dans le panier ---------------------------------------------------

export type PromoCheck = { ok: true; code: AppliedCode } | { ok: false; error: string };

const codeReasons: Record<string, string> = {
  invalid: "Ce code n'existe pas ou n'est plus valable. Vérifiez l'orthographe.",
  expired: "Ce code a expiré.",
  used_up: "Ce code a déjà été utilisé le nombre de fois prévu.",
  too_many_attempts: "Trop d'essais de codes promo. Réessayez dans une heure.",
};


/**
 * Vérification d'un code (10 essais ratés par heure et par visiteur, en base).
 * tolerant : une panne de la vérification n'empêche pas la commande (place_order revérifie).
 */
async function verifyCode(raw: string, { tolerant = false } = {}): Promise<PromoCheck> {
  const code = String(raw ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return { ok: false, error: codeReasons.invalid };
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { ok: false, error: "Les codes promo ne sont pas disponibles pour le moment." };
  try {
    const { data, error } = await createServiceClient().rpc("check_promo_code", { p_code: code, p_client: await requestKey("code-promo") });
    if (error) throw error;
    const r = data as { ok: boolean; reason?: string; code?: string; kind?: "percent" | "amount"; value?: number; min_order?: number };
    if (!r?.ok || !r.code || !r.kind) return { ok: false, error: codeReasons[r?.reason ?? "invalid"] ?? codeReasons.invalid };
    return { ok: true, code: { code: r.code, kind: r.kind, value: Number(r.value), minOrder: Number(r.min_order ?? 0) } };
  } catch (err) {
    console.error("[code promo] vérification impossible", err);
    if (tolerant) return { ok: true, code: { code, kind: "amount", value: 0, minOrder: 0 } };
    return { ok: false, error: "Vérification impossible pour le moment. Réessayez." };
  }
}

/**
 * Vérifie un code promo (clé de service : la table des codes n'est jamais lisible
 * par le public). Renvoie seulement le type, la valeur et le minimum ; la remise
 * est recalculée et le code revérifié par place_order au moment de la commande.
 */
export async function checkPromoCode(raw: string): Promise<PromoCheck> {
  return verifyCode(raw);
}
