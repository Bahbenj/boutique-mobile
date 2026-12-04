import "server-only";
import { supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

/**
 * Connexion des CLIENTS avec Google (jamais l'admin : e-mail, mot de passe et code
 * à 6 chiffres seulement). Le bouton n'apparaît que si GOOGLE_AUTH_ENABLED=1, lu à
 * chaque requête (pas besoin de reconstruire le site pour l'activer ou le couper).
 * Réglages Google Cloud et Supabase : DEPLOIEMENT.md, « Connexion avec Google ».
 */
export const googleAuthEnabled = () => process.env.GOOGLE_AUTH_ENABLED?.trim() === "1";

/**
 * Google réellement activé dans Supabase (Authentication → Providers) ? Sans cela,
 * Supabase afficherait une page d'erreur brute au lieu de Google. Réponse publique
 * (clé anon), vérifiée au clic ; Supabase injoignable = indisponible.
 */
export async function googleProviderReady(): Promise<boolean> {
  if (!supabaseUrl || !supabaseAnonKey) return false;
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: supabaseAnonKey },
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return false;
    const settings = (await res.json()) as { external?: { google?: boolean } };
    return settings.external?.google === true;
  } catch {
    return false;
  }
}

/**
 * Erreur renvoyée par Supabase Auth au retour de Google (?error=…&error_code=…)
 * → clé du message affiché sur /compte/connexion (components/account/AuthShell.tsx).
 */
export function oauthErrorReason(error: string | null, code: string | null, description: string | null): string {
  const text = `${code ?? ""} ${description ?? ""}`.toLowerCase();
  if (text.includes("user_banned") || text.includes("banned")) return "suspendu";
  // Lien e-mail expiré ou déjà utilisé (Supabase répond aussi access_denied) : pas une annulation
  if (/otp_expired|otp_disabled|email link|token has expired|invalid or has expired/.test(text)) return "lien";
  if (/email_exists|identity_already_exists|user_already_exists|already registered|already exists/.test(text)) return "deja-inscrit";
  if (/provider_disabled|not enabled|unsupported provider/.test(text)) return "google-indisponible";
  if (error === "access_denied") return "annule";
  return "google";
}
