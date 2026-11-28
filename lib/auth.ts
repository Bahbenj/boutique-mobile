import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { isSupabaseConfigured } from "./supabase/env";
import { createClient } from "./supabase/server";

/** owner = propriétaire (tout + équipe) ; manager = gérant (tout) ; seller = vendeur (commandes, réparations, stock). */
export type StaffRole = "owner" | "manager" | "seller";
export type Staff = {
  id: string;
  email: string;
  role: StaffRole;
  /** Heure d'ouverture de la session (après le mot de passe), ISO. */
  sessionStartedAt: string | null;
  /** Fin de la session (ouverture + 12 heures, sans prolongation), ISO. */
  sessionExpiresAt: string | null;
};
/** Compatibilité : un « admin » est un membre de l'équipe (voir requireAdmin pour le rôle). */
export type Admin = Staff;

export const roleLabels: Record<StaffRole, string> = { owner: "Propriétaire", manager: "Gérant", seller: "Vendeur" };

/**
 * État de la session pour l'admin (staff_gate, migration 28) :
 *  - member : compte présent dans public.admins ;
 *  - aal : « aal1 » après le mot de passe, « aal2 » après le code à 6 chiffres ;
 *  - factors : appareils d'authentification activés (0 = activation à faire) ;
 *  - ok : session complète (aal2, session ouverte depuis moins de 12 heures, pas de blocage) : seule
 *    condition d'accès, vérifiée aussi par la base dans chaque règle (is_staff…).
 * null : pas connecté, ou base sans la migration 28 (accès refusé, jamais ouvert).
 */
export type StaffGate = {
  member: boolean;
  role?: StaffRole;
  aal?: "aal1" | "aal2";
  factors?: number;
  session_started_at?: string | null;
  session_expires_at?: string | null;
  session_valid?: boolean;
  locked_until?: string | null;
  ok?: boolean;
};

export const getStaffGate = cache(async (): Promise<{ gate: StaffGate | null; userId: string | null; email: string; dbReady: boolean }> => {
  if (!isSupabaseConfigured) return { gate: null, userId: null, email: "", dbReady: true };
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return { gate: null, userId: null, email: "", dbReady: true };
  const email = typeof claims.email === "string" ? claims.email : "";
  const { data: gate, error } = await supabase.rpc("staff_gate");
  if (error) {
    // Base sans la migration 28 : l'admin reste fermé (jamais d'accès sans double authentification)
    console.error("[supabase] staff_gate indisponible : appliquez supabase/all-in-one.sql", { code: error.code, message: error.message });
    return { gate: null, userId: claims.sub, email, dbReady: false };
  }
  return { gate: gate as StaffGate, userId: claims.sub, email, dbReady: true };
});

/**
 * Membre de l'équipe connecté avec la double authentification, ou null. Point
 * unique de contrôle d'accès (DAL) : chaque page et chaque Server Action de
 * l'admin passe par requireStaff, requireAdmin ou requireOwner, en plus du proxy.
 */
export const getStaff = cache(async (): Promise<Staff | null> => {
  const { gate, userId, email } = await getStaffGate();
  if (!gate?.member || !gate.ok || !userId) return null;
  const role = gate.role;
  if (role !== "owner" && role !== "manager" && role !== "seller") return null;
  return { id: userId, email, role, sessionStartedAt: gate.session_started_at ?? null, sessionExpiresAt: gate.session_expires_at ?? null };
});

/** Propriétaire ou gérant (accès complet), sinon null. */
export const getAdmin = cache(async (): Promise<Staff | null> => {
  const staff = await getStaff();
  return staff && staff.role !== "seller" ? staff : null;
});

/** Toute l'équipe : commandes, réparations, stock. Sinon, page de connexion (le proxy choisit l'écran : mot de passe, code ou activation). */
export async function requireStaff(): Promise<Staff> {
  const staff = await getStaff();
  if (!staff) redirect("/admin/login");
  return staff;
}

/** Propriétaire ou gérant. Un vendeur est renvoyé vers les commandes (son écran d'accueil). */
export async function requireAdmin(): Promise<Staff> {
  const staff = await requireStaff();
  if (staff.role === "seller") redirect("/admin/commandes");
  return staff;
}

/** Propriétaire seul (gestion de l'équipe, journal d'activité). */
export async function requireOwner(): Promise<Staff> {
  const staff = await requireAdmin();
  if (staff.role !== "owner") redirect("/admin");
  return staff;
}

/** Cible de redirection après connexion : chemin interne à /admin uniquement (jamais un écran de connexion). */
export function safeAdminPath(next: unknown) {
  return typeof next === "string" && /^\/admin(\/[\w\-/]*)?$/.test(next) && !next.startsWith("/admin/login") ? next : "/admin";
}
