"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { accountDateTime, accountRpcArgs, parseAccountFilters, toAccountRow } from "@/lib/admin/accounts-shared";
import { toCsv } from "@/lib/admin/csv";
import { verifyCode } from "@/lib/admin/mfa";
import type { ActionResult } from "@/lib/admin/schema";
import { requireAdmin, requireOwner } from "@/lib/auth";
import { formatMlPhone } from "@/lib/phone";
import { logSupabaseError } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";

/**
 * Comptes clients : suspendre / réactiver (propriétaire et gérant), supprimer
 * (propriétaire), exporter (propriétaire et gérant). Chaque action revérifie le
 * rôle ici, puis la base (is_admin / is_owner, double authentification) ; tout
 * est inscrit au journal d'activité par la base. Suppression et export : un
 * nouveau code à 6 chiffres est exigé (staff_recent_mfa en base).
 */

const UUID = z.uuid();

const messages: Record<string, string> = {
  not_a_customer: "Ce compte appartient à l'équipe : il se gère dans Équipe.",
  not_found: "Ce compte n'existe plus.",
  order_in_progress: "Une commande de ce client est encore en cours : attendez sa livraison ou annulez-la avant de supprimer le compte.",
  repair_in_progress: "Une réparation de ce client est encore en cours : clôturez-la avant de supprimer le compte.",
  step_up_required: "Confirmez avec un nouveau code à 6 chiffres.",
  forbidden: "Action réservée : reconnectez-vous.",
};
const friendly = (message: string, fallback: string) => messages[Object.keys(messages).find((k) => message.includes(k)) ?? ""] ?? fallback;

export async function setAccountSuspended(input: { userId: string; suspend: boolean; reason?: string }): Promise<ActionResult> {
  await requireAdmin();
  const parsed = z
    .object({ userId: UUID, suspend: z.boolean(), reason: z.string().trim().max(200, "200 caractères au plus.").optional() })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Demande invalide." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_customer_suspended", {
    p_user: parsed.data.userId,
    p_suspend: parsed.data.suspend,
    p_reason: parsed.data.reason || null,
  });
  if (error) {
    logSupabaseError("suspension d'un compte client", error);
    return { ok: false, error: friendly(error.message, "Le changement n'a pas été enregistré. Réessayez.") };
  }
  refresh();
  return { ok: true };
}

export async function deleteAccount(input: { userId: string; code: string }): Promise<ActionResult> {
  await requireOwner();
  const parsed = z.object({ userId: UUID, code: z.string().max(12) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Compte introuvable." };
  const check = await verifyCode(parsed.data.code);
  if (!check.ok) return { ok: false, error: check.error };
  const { error } = await check.supabase.rpc("owner_delete_customer", { p_user: parsed.data.userId });
  if (error) {
    logSupabaseError("suppression d'un compte client", error);
    return { ok: false, error: friendly(error.message, "La suppression n'a pas abouti. Réessayez.") };
  }
  return { ok: true };
}

/** Export CSV (mêmes filtres que la liste, 10 000 comptes au plus), journalisé par la base. */
export async function exportAccounts(input: { params: Record<string, string>; code: string }): Promise<ActionResult<{ csv: string; filename: string; count: number }>> {
  await requireAdmin();
  const params = z.record(z.string().max(30), z.string().max(80)).safeParse(input.params);
  if (!params.success) return { ok: false, error: "Filtres invalides." };
  const filters = parseAccountFilters(params.data);
  const check = await verifyCode(String(input.code ?? ""));
  if (!check.ok) return { ok: false, error: check.error };
  const { data, error } = await check.supabase.rpc("admin_customer_accounts_export", accountRpcArgs(filters));
  if (error) {
    logSupabaseError("export des comptes clients", error);
    return { ok: false, error: friendly(error.message, "L'export n'a pas abouti. Réessayez.") };
  }
  const rows = ((data ?? []) as Record<string, unknown>[]).map(toAccountRow);
  const csv = toCsv([
    ["Nom", "E-mail", "Téléphone", "Inscription", "E-mail confirmé", "Inscrit le", "Dernière connexion", "Commandes", "Total dépensé (FCFA)", "Statut"],
    ...rows.map((r) => [
      r.fullName,
      r.email,
      r.phone ? formatMlPhone(r.phone) : "",
      r.provider === "google" ? "Google" : "E-mail",
      r.emailConfirmed,
      accountDateTime.format(new Date(r.createdAt)),
      r.lastSignIn ? accountDateTime.format(new Date(r.lastSignIn)) : "",
      r.ordersCount,
      r.totalSpent,
      r.suspended ? "Suspendu" : "Actif",
    ]),
  ]);
  return { ok: true, data: { csv, filename: `comptes-clients-${new Date().toISOString().slice(0, 10)}.csv`, count: rows.length } };
}
