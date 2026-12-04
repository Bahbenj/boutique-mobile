import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { oauthErrorReason } from "@/lib/google-auth";
import { safeNextPath } from "@/lib/safe-path";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Retour des liens e-mail (confirmation d'inscription, lien magique, mot de
 * passe oublié) et de Google. Deux formats :
 *  - ?token_hash=…&type=… : lien e-mail (modèles Supabase du README), fonctionne
 *    même ouvert sur un autre appareil ;
 *  - ?code=… : retour de Google (PKCE, même navigateur).
 * Mêmes règles que la connexion par e-mail : compte suspendu refusé (Supabase Auth
 * le refuse déjà ; profiles.suspended_at revérifié), profil créé s'il manque.
 * Google : jamais pour un membre de l'équipe (table admins), même si l'e-mail est le
 * sien ; la session ouverte est aussitôt fermée (l'admin reste e-mail + mot de
 * passe + code à 6 chiffres).
 * Puis : profil incomplet (téléphone, CGV) → /compte/completer ; sinon la page
 * demandée, interne au site uniquement (safeNextPath : pas de redirection ouverte).
 */
const OTP_TYPES = new Set<EmailOtpType>(["signup", "magiclink", "recovery", "email", "invite", "email_change"]);

type Claims = { sub?: string; email?: string; amr?: { method?: string }[]; user_metadata?: { full_name?: string; name?: string } };

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeNextPath(url.searchParams.get("next"));
  const fail = (reason: string) => NextResponse.redirect(new URL(`/compte/connexion?erreur=${reason}&next=${encodeURIComponent(next)}`, url.origin));

  // Erreur renvoyée par Supabase Auth ou Google (annulation, compte suspendu, e-mail déjà inscrit…)
  if (url.searchParams.get("error") || url.searchParams.get("error_code")) {
    return fail(oauthErrorReason(url.searchParams.get("error"), url.searchParams.get("error_code"), url.searchParams.get("error_description")));
  }

  const supabase = await createClient();
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  let error: { code?: string; message?: string } | null = null;
  if (code) ({ error } = await supabase.auth.exchangeCodeForSession(code));
  else if (tokenHash && type && OTP_TYPES.has(type)) ({ error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash }));
  else return fail("lien");
  if (error) {
    const reason = oauthErrorReason(null, error.code ?? null, error.message ?? null);
    // Lien e-mail : tout échec autre qu'un compte suspendu = lien périmé ou déjà utilisé
    return fail(code || reason === "suspendu" ? reason : "lien");
  }

  const { data } = await supabase.auth.getClaims();
  const claims = (data?.claims ?? {}) as Claims;
  const uid = claims.sub;
  if (!uid) return fail(code ? "google" : "lien");
  const viaGoogle = Boolean(code) || (claims.amr ?? []).some((a) => a.method === "oauth");

  // Contrôles avec la clé de service (la table admins n'est lisible que de l'équipe).
  // Clé absente ou base injoignable : une connexion Google est refusée (prudence).
  let service: ReturnType<typeof createServiceClient> | null = null;
  try {
    service = createServiceClient();
  } catch {
    service = null;
  }
  const refuse = async (reason: string) => {
    await supabase.auth.signOut({ scope: "local" });
    return fail(reason);
  };
  if (service) {
    const [staff, profile] = await Promise.all([
      service.from("admins").select("user_id").eq("user_id", uid).maybeSingle(),
      service.from("profiles").select("id, suspended_at").eq("id", uid).maybeSingle(),
    ]);
    if (viaGoogle && (staff.error || staff.data)) return refuse("google-refuse");
    if (profile.data?.suspended_at) return refuse("suspendu");
    // Profil manquant (compte créé avant le déclencheur, ou échec de celui-ci) : créé vide
    if (!profile.error && !profile.data) {
      const name = (claims.user_metadata?.full_name ?? claims.user_metadata?.name ?? "").trim().slice(0, 80);
      await service.from("profiles").upsert({ id: uid, full_name: name }, { onConflict: "id", ignoreDuplicates: true });
    }
  } else if (viaGoogle) {
    return refuse("google");
  }

  // Mot de passe oublié : directement au choix du nouveau mot de passe
  if (type === "recovery") return NextResponse.redirect(new URL("/compte/nouveau-mot-de-passe", url.origin));

  const { data: p } = await supabase.from("profiles").select("full_name, phone, cgv_accepted_at").eq("id", uid).maybeSingle();
  if (!p || !p.phone || !p.cgv_accepted_at || (p.full_name ?? "").trim().length < 2) {
    return NextResponse.redirect(new URL(`/compte/completer?next=${encodeURIComponent(next)}`, url.origin));
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
