"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { recordLogin } from "@/lib/admin/login-journal";
import { lockedMessage, NO_SERVICE_KEY, passwordFailed, passwordLocked, passwordSucceeded } from "@/lib/admin/mfa";
import { safeAdminPath, type StaffGate } from "@/lib/auth";
import { isSupabaseConfigured, publicConfigProblem } from "@/lib/supabase/env";
import { classifyAuthError, logSupabaseError, maskEmail } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { TURNSTILE_FIELD, verifyTurnstile } from "@/lib/turnstile";

/**
 * kind distingue pour l'interface :
 *  - credentials : e-mail ou mot de passe faux ;
 *  - forbidden   : identifiants justes mais compte absent de public.admins ;
 *  - config      : problème côté serveur (clé, URL, base non initialisée).
 */
export type LoginState = {
  kind?: "credentials" | "forbidden" | "config" | "network" | "rate_limit" | "unconfirmed" | "locked" | "robot";
  error?: string;
  hint?: string;
  email?: string;
};

const loginSchema = z.object({
  email: z.email("Adresse e-mail invalide.").max(200),
  password: z.string().min(1, "Mot de passe requis.").max(200),
  next: z.string().optional(),
});

const CONFIG_HINT = "Détails dans le terminal du serveur.";

/**
 * Connexion admin, étape 1 : e-mail + mot de passe Supabase (5 erreurs par e-mail
 * et 20 par adresse IP en 15 minutes, puis blocage), puis vérification du rôle.
 * Étape 2, obligatoire : code à 6 chiffres (/admin/login/code), ou activation de
 * la double authentification à la première connexion (/admin/login/activation).
 */
export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  if (!isSupabaseConfigured) {
    return { kind: "config", error: "Supabase n'est pas configuré.", hint: "Renseignez .env.local (voir .env.example) puis redémarrez le serveur." };
  }

  const parsed = loginSchema.safeParse({ email: formData.get("email") ?? "", password: formData.get("password") ?? "", next: formData.get("next") ?? undefined });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { kind: "credentials", error: parsed.error.issues[0].message, email };

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { kind: "config", error: NO_SERVICE_KEY, email };
  // Anti-robot (Cloudflare Turnstile, si configuré) avant tout essai de mot de passe
  // Journal des connexions (propriétaire) : chaque essai, réussi ou non
  const journal = (outcome: Parameters<typeof recordLogin>[0]["outcome"], userId?: string | null) =>
    recordLogin({ email: parsed.data.email, userId, step: "password", outcome });

  const human = await verifyTurnstile(formData.get(TURNSTILE_FIELD), "admin-login");
  if (!human.ok) {
    if (!human.unreachable) await journal("robot");
    return { kind: "robot", error: human.error, email };
  }
  const locked = await passwordLocked(parsed.data.email);
  if (locked) {
    await journal("locked");
    return { kind: "locked", error: lockedMessage(locked), email };
  }

  const supabase = await createClient();
  const { data: signed, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    const kind = classifyAuthError(error);
    // Erreur réelle dans le terminal : jamais le mot de passe ni les clés
    logSupabaseError("connexion admin refusée", error, { email: maskEmail(parsed.data.email), classe: kind });
    switch (kind) {
      case "credentials": {
        // Message identique que le compte existe ou non : ne révèle rien
        const until = await passwordFailed(parsed.data.email);
        await journal(until ? "locked" : "bad_password");
        if (until) return { kind: "locked", error: lockedMessage(until), email };
        return { kind, error: "E-mail ou mot de passe incorrect.", email };
      }
      case "unconfirmed":
        return { kind, error: "Ce compte n'est pas confirmé.", hint: "Supabase → Authentication → Users : confirmez l'utilisateur.", email };
      case "rate_limit":
        return { kind, error: "Trop de tentatives. Réessayez dans quelques minutes.", email };
      case "network":
        return { kind, error: "Supabase est injoignable.", hint: "Vérifiez NEXT_PUBLIC_SUPABASE_URL et la connexion internet. " + CONFIG_HINT, email };
      case "config": {
        const problem = publicConfigProblem();
        if (problem) console.error(`[supabase] indice de configuration : ${problem}`);
        return {
          kind,
          error: "Erreur de configuration : Supabase refuse la clé publique.",
          hint: (problem ?? "Vérifiez NEXT_PUBLIC_SUPABASE_ANON_KEY dans .env.local, puis redémarrez le serveur.") + " " + CONFIG_HINT,
          email,
        };
      }
      default:
        return { kind: "config", error: "Erreur inattendue de Supabase.", hint: CONFIG_HINT, email };
    }
  }

  // Identifiants valides : le compte fait-il partie de l'équipe ? (staff_gate, migration 28)
  const { data: gate, error: roleError } = await supabase.rpc("staff_gate");
  if (roleError) {
    logSupabaseError("vérification du rôle admin impossible", roleError, { email: maskEmail(parsed.data.email) });
    await supabase.auth.signOut();
    return {
      kind: "config",
      error: "Erreur de configuration : impossible de vérifier l'accès à l'administration.",
      hint: "La base n'est pas à jour : exécutez supabase/all-in-one.sql dans Supabase (SQL Editor). " + CONFIG_HINT,
      email,
    };
  }
  if (!(gate as StaffGate | null)?.member) {
    console.error("[supabase] connexion réussie mais compte hors de l'équipe", { email: maskEmail(parsed.data.email) });
    await journal("not_staff", signed.user?.id);
    await supabase.auth.signOut();
    return {
      kind: "forbidden",
      error: "Ce compte n'est pas autorisé à accéder à l'administration.",
      hint: "Ajoutez-le dans la table public.admins (voir supabase/README.md, étape 3).",
      email,
    };
  }
  await passwordSucceeded(parsed.data.email);
  await journal("password_ok", signed.user?.id);

  // Étape 2 : code à 6 chiffres, ou activation à la première connexion
  const next = safeAdminPath(parsed.data.next);
  const target = Number((gate as StaffGate).factors ?? 0) > 0 ? "/admin/login/code" : "/admin/login/activation";
  redirect(next === "/admin" ? target : `${target}?next=${encodeURIComponent(next)}`);
}

/** Me déconnecter : cet appareil seulement (les autres sessions restent ouvertes). */
export async function signOut() {
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "local" });
  }
  redirect("/admin/login");
}

/** Déconnecter tous mes appareils : toutes mes sessions sont fermées (refus immédiat en base), puis connexion. */
export async function signOutEverywhere() {
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    await supabase.rpc("staff_log_security", { p_event: "signout_all" });
    const { error } = await supabase.auth.signOut({ scope: "global" });
    if (error) logSupabaseError("déconnexion de tous les appareils", error);
  }
  redirect("/admin/login?deconnecte=1");
}
