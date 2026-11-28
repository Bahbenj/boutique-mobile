"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { recordLogin } from "@/lib/admin/login-journal";
import { enrollDevice, verifyCode, type CodeCheck } from "@/lib/admin/mfa";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/admin/schema";
import { getStaffGate, requireStaff, safeAdminPath } from "@/lib/auth";
import { logSupabaseError } from "@/lib/supabase/errors";

/**
 * Double authentification de l'équipe : code à chaque connexion, activation à la
 * première connexion, appareils supplémentaires. Toujours la session de la
 * personne (jamais la clé de service pour vérifier un code).
 */

export type CodeState = { error?: string; locked?: boolean };

/** Journal des connexions : résultat de l'étape « code » (connexion ou première activation). */
async function journalCode(res: CodeCheck) {
  if (!res.ok && !res.wrong && !res.locked) return; // code mal tapé (pas 6 chiffres) ou panne : rien n'a été essayé
  const { data } = await (res.ok ? res.supabase : await createClient()).auth.getClaims();
  const email = typeof data?.claims?.email === "string" ? data.claims.email : "";
  await recordLogin({ email, userId: data?.claims?.sub ?? null, step: "code", outcome: res.ok ? "success" : res.locked ? "locked" : "bad_code" });
}

/** Connexion, étape 2 : code à 6 chiffres. Réussite → session aal2, inscrite au journal, puis l'admin. */
export async function verifyLoginCode(_prev: CodeState, formData: FormData): Promise<CodeState> {
  const { gate } = await getStaffGate();
  if (!gate?.member) redirect("/admin/login");
  const res = await verifyCode(String(formData.get("code") ?? ""));
  await journalCode(res);
  if (!res.ok) return { error: res.error, locked: res.locked };
  const { error } = await res.supabase.rpc("staff_log_login");
  if (error) logSupabaseError("journal de connexion", error);
  redirect(safeAdminPath(formData.get("next")));
}

export type EnrollStart = ActionResult<{ factorId: string; qr: string; secret: string; name: string }>;

/**
 * Nouvel appareil : première activation (mot de passe fait, aucun appareil) ou
 * appareil supplémentaire (session complète). Renvoie le QR code et la clé.
 */
export async function startEnrollment(name?: string): Promise<EnrollStart> {
  const { gate } = await getStaffGate();
  const first = gate?.member && Number(gate.factors ?? 0) === 0;
  if (!gate?.member || (!first && !gate.ok)) return { ok: false, error: "Session expirée : reconnectez-vous." };
  const label = z.string().trim().max(40).safeParse(name ?? "");
  const res = await enrollDevice(label.success && label.data ? label.data : first ? "Téléphone" : "Second appareil");
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, data: { factorId: res.factorId, qr: res.qr, secret: res.secret, name: res.name } };
}

/** Activation confirmée par un premier code de l'appareil. Première activation : ouvre l'admin. */
export async function confirmEnrollment(input: { factorId: string; code: string; next?: string }): Promise<ActionResult> {
  const { gate } = await getStaffGate();
  if (!gate?.member) return { ok: false, error: "Session expirée : reconnectez-vous." };
  const first = Number(gate.factors ?? 0) === 0;
  if (!first && !gate.ok) return { ok: false, error: "Session expirée : reconnectez-vous." };
  const parsed = z.object({ factorId: z.uuid(), code: z.string().max(12) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Demande invalide : recommencez l'activation." };
  const res = await verifyCode(parsed.data.code, parsed.data.factorId);
  if (first) await journalCode(res);
  if (!res.ok) return { ok: false, error: res.error };
  if (first) {
    const { error } = await res.supabase.rpc("staff_log_login");
    if (error) logSupabaseError("journal de connexion", error);
    redirect(safeAdminPath(input.next));
  }
  await res.supabase.rpc("staff_log_security", { p_event: "device_added" });
  refresh();
  return { ok: true };
}

/** Retirer un de ses appareils (nouveau code exigé) ; le dernier ne se retire jamais. */
export async function removeMyDevice(input: { factorId: string; code: string }): Promise<ActionResult> {
  await requireStaff();
  const parsed = z.object({ factorId: z.uuid(), code: z.string().max(12) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Appareil introuvable." };
  const check = await verifyCode(parsed.data.code);
  if (!check.ok) return { ok: false, error: check.error };
  const { data } = await check.supabase.auth.mfa.listFactors();
  const verified = (data?.totp ?? []).filter((f) => f.status === "verified");
  if (!verified.some((f) => f.id === parsed.data.factorId)) return { ok: false, error: "Appareil introuvable." };
  if (verified.length < 2) return { ok: false, error: "C'est votre seul appareil : ajoutez-en un autre avant de le retirer." };
  const { error } = await check.supabase.auth.mfa.unenroll({ factorId: parsed.data.factorId });
  if (error) {
    logSupabaseError("retrait d'un appareil", error);
    return { ok: false, error: "L'appareil n'a pas été retiré. Réessayez." };
  }
  await check.supabase.rpc("staff_log_security", { p_event: "device_removed" });
  refresh();
  return { ok: true };
}
