import "server-only";
import { createHash } from "node:crypto";
import { siteConfig } from "@/config/site";
import { requestKey } from "@/lib/request-key";
import { logSupabaseError } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Double authentification de l'équipe (MFA TOTP de Supabase Auth) : vérification
 * du code avec limite (5 erreurs → 15 minutes de blocage, en base : migration 28),
 * activation d'un appareil, limites du mot de passe admin. Les compteurs sont
 * écrits avec la clé de service : un membre ne peut pas les remettre à zéro.
 * Sans clé de service, l'admin refuse les codes (jamais de code sans limite).
 */

export const CODE_LIMIT = { max: 5, minutes: 15 };
export const PASSWORD_LIMIT = { email: 5, ip: 20, minutes: 15 };

const time = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: siteConfig.timeZone });
export const lockedMessage = (until: string) =>
  `Trop d'essais : accès bloqué jusqu'à ${time.format(new Date(until))}. Si vous avez perdu votre téléphone, demandez au propriétaire de réinitialiser votre double authentification.`;

function service() {
  try {
    return createServiceClient();
  } catch {
    return null;
  }
}

export const NO_SERVICE_KEY = "Configuration incomplète : SUPABASE_SERVICE_ROLE_KEY est absente du serveur (voir .env.example).";

/** Verrou en cours pour ce compteur, ou null. */
async function lockedUntil(kind: string, client: string) {
  const svc = service();
  if (!svc) return null;
  const { data } = await svc.rpc("staff_auth_locked_until", { p_kind: kind, p_client: client });
  return (data as string | null) ?? null;
}

async function failed(kind: string, client: string, max: number) {
  const { data } = await service()!.rpc("staff_auth_failed", { p_kind: kind, p_client: client, p_max: max, p_minutes: CODE_LIMIT.minutes });
  return (data as string | null) ?? null;
}

async function succeeded(kind: string, client: string) {
  await service()?.rpc("staff_auth_succeeded", { p_kind: kind, p_client: client });
}

/** wrong : un vrai code a été essayé et refusé (compte dans la limite) ; locked : bloqué. */
export type CodeCheck = { ok: true; supabase: Awaited<ReturnType<typeof createClient>> } | { ok: false; error: string; locked?: boolean; wrong?: boolean };

const invalidCode = (e: { code?: string; message: string; status?: number }) =>
  e.code === "mfa_verification_failed" || e.code === "mfa_challenge_expired" || /invalid totp|invalid code/i.test(e.message) || e.status === 422;

/**
 * Vérifie un code à 6 chiffres sur les appareils activés du membre connecté (ou sur
 * `factorId`, appareil en cours d'activation). Réussite : la session passe en aal2
 * et l'heure du code est mise à jour dans le jeton (actions sensibles). Le client
 * Supabase renvoyé porte déjà la nouvelle session.
 */
export async function verifyCode(rawCode: string, factorId?: string): Promise<CodeCheck> {
  const code = String(rawCode ?? "").replace(/\D/g, "");
  if (code.length !== 6) return { ok: false, error: "Le code a 6 chiffres." };
  const svc = service();
  if (!svc) return { ok: false, error: NO_SERVICE_KEY };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const uid = auth?.claims?.sub;
  if (!uid) return { ok: false, error: "Session expirée : reconnectez-vous." };

  const until = await lockedUntil("code", uid);
  if (until) return { ok: false, error: lockedMessage(until), locked: true };

  let ids: string[];
  if (factorId) {
    ids = [factorId];
  } else {
    const { data: f, error } = await supabase.auth.mfa.listFactors();
    if (error) {
      logSupabaseError("liste des appareils (double authentification)", error);
      return { ok: false, error: "Vérification impossible pour le moment. Réessayez." };
    }
    ids = (f?.totp ?? []).filter((x) => x.status === "verified").map((x) => x.id);
    if (!ids.length) return { ok: false, error: "Aucun appareil activé : activez d'abord la double authentification." };
  }

  for (const id of ids) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code });
    if (!error) {
      await succeeded("code", uid);
      return { ok: true, supabase };
    }
    if (!invalidCode(error)) {
      logSupabaseError("vérification du code", error);
      return { ok: false, error: "Vérification impossible pour le moment. Réessayez." };
    }
  }

  const locked = await failed("code", uid, CODE_LIMIT.max);
  if (locked) return { ok: false, error: lockedMessage(locked), locked: true, wrong: true };
  return { ok: false, wrong: true, error: "Code incorrect. Vérifiez que l'heure de votre téléphone est automatique, puis réessayez (5 essais au plus)." };
}

/**
 * Nouvel appareil : QR code et clé à saisir à la main. Les activations commencées
 * puis abandonnées (non vérifiées) sont effacées d'abord.
 */
export async function enrollDevice(name: string) {
  const supabase = await createClient();
  const { data: f } = await supabase.auth.mfa.listFactors();
  for (const x of f?.all ?? []) {
    if (x.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: x.id });
  }
  const used = new Set((f?.all ?? []).filter((x) => x.status === "verified").map((x) => x.friendly_name));
  let label = name.trim().slice(0, 40) || "Téléphone";
  for (let i = 2; used.has(label); i++) label = `${name.trim().slice(0, 36) || "Appareil"} ${i}`;
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: label, issuer: `${siteConfig.name} (admin)` });
  if (error || !data) {
    if (error) logSupabaseError("activation de la double authentification", error);
    return { ok: false as const, error: /disabled|not enabled/i.test(error?.message ?? "") ? "La double authentification n'est pas activée dans Supabase (Authentication → Multi-Factor → TOTP)." : "Activation impossible pour le moment. Réessayez." };
  }
  return { ok: true as const, factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret, name: label };
}

/** Ses appareils activés (Mon compte). */
export async function listMyDevices() {
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.listFactors();
  return (data?.totp ?? []).filter((f) => f.status === "verified").map((f) => ({ id: f.id, name: f.friendly_name ?? "Appareil", createdAt: f.created_at }));
}

// --- Mot de passe admin : 5 erreurs par e-mail, 20 par adresse IP, en 15 minutes ----------

const emailKey = (email: string) => createHash("sha256").update(`admin-login:${email.trim().toLowerCase()}`).digest("hex");

export async function passwordLocked(email: string) {
  if (!service()) return null;
  const ip = await requestKey("admin-login");
  return (await lockedUntil("password_email", emailKey(email))) ?? (ip ? await lockedUntil("password_ip", ip) : null);
}

export async function passwordFailed(email: string) {
  if (!service()) return null;
  const ip = await requestKey("admin-login");
  const byEmail = await failed("password_email", emailKey(email), PASSWORD_LIMIT.email);
  const byIp = ip ? await failed("password_ip", ip, PASSWORD_LIMIT.ip) : null;
  return byEmail ?? byIp;
}

export async function passwordSucceeded(email: string) {
  await succeeded("password_email", emailKey(email));
}
