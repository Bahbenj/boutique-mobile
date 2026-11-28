import "server-only";
import { headers } from "next/headers";

/**
 * Cloudflare Turnstile (vérification anti-robot, sans image à déchiffrer) sur
 * l'inscription, la connexion (client et admin), le lien par e-mail, la commande
 * et la demande de réparation.
 *
 * Activé seulement si les DEUX clés sont présentes :
 *   NEXT_PUBLIC_TURNSTILE_SITE_KEY (publique, affiche le widget)
 *   TURNSTILE_SECRET_KEY           (secrète, serveur seulement)
 * Sans elles : aucun widget, aucune vérification (développement, démo).
 *
 * Le jeton est à usage unique, lié à une action (`TurnstileAction`) et vérifié
 * ici, côté serveur, auprès de Cloudflare : un robot qui appelle l'action
 * serveur directement, sans le widget, est refusé.
 */

export const TURNSTILE_FIELD = "cf-turnstile-response";

export type TurnstileAction = "signup" | "login" | "magic-link" | "admin-login" | "order" | "repair";

/** ok : jeton valide (ou Turnstile désactivé). unreachable : Cloudflare injoignable (rien n'est prouvé). */
export type TurnstileResult = { ok: true } | { ok: false; unreachable?: boolean; error: string };

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export const turnstileEnabled = () => Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() && process.env.TURNSTILE_SECRET_KEY?.trim());

export const TURNSTILE_MISSING = "Cochez la case « Je ne suis pas un robot » (vérification Cloudflare) avant de continuer.";
export const TURNSTILE_FAILED = "La vérification anti-robot a échoué ou a expiré. Recochez la case, puis réessayez.";
export const TURNSTILE_UNREACHABLE = "La vérification anti-robot est momentanément indisponible. Réessayez dans un instant.";

export async function verifyTurnstile(token: unknown, action: TurnstileAction): Promise<TurnstileResult> {
  if (!turnstileEnabled()) return { ok: true };
  const response = typeof token === "string" ? token.trim() : "";
  // Jeton Cloudflare : 2 048 caractères au plus
  if (!response || response.length > 2048) return { ok: false, error: TURNSTILE_MISSING };

  const h = await headers();
  const ip = h.get("x-real-ip")?.trim() || h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!.trim(), response });
  if (ip) body.set("remoteip", ip);

  let data: { success?: boolean; action?: string; "error-codes"?: string[] };
  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body, cache: "no-store", signal: AbortSignal.timeout(8_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  } catch (err) {
    console.error("[turnstile] vérification impossible (Cloudflare injoignable)", err instanceof Error ? err.message : err);
    return { ok: false, unreachable: true, error: TURNSTILE_UNREACHABLE };
  }

  const codes = data["error-codes"] ?? [];
  if (codes.some((c) => c.startsWith("missing-input-secret") || c.startsWith("invalid-input-secret"))) {
    // Erreur de configuration : jamais la clé elle-même dans le journal
    console.error("[turnstile] TURNSTILE_SECRET_KEY refusée par Cloudflare : vérifiez la clé secrète du widget.");
  }
  if (!data.success) return { ok: false, error: TURNSTILE_FAILED };
  // Jeton émis pour un autre formulaire du site : refusé (les clés de test de Cloudflare n'ont pas d'action)
  if (data.action && data.action !== action) return { ok: false, error: TURNSTILE_FAILED };
  return { ok: true };
}
