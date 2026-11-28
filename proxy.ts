import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/safe-path";
import { supabaseCookieOptions } from "@/lib/supabase/env";

/**
 * Première barrière, avant chaque page concernée (Next.js 16 : remplace middleware.ts).
 * Rafraîchit la session Supabase, puis :
 *  - /admin : membres de l'équipe seulement (table public.admins), avec la double
 *    authentification : mot de passe (/admin/login), puis code à 6 chiffres
 *    (/admin/login/code) ou activation à la première connexion
 *    (/admin/login/activation). Sans code, aucune autre page. Un compte client
 *    n'y entre jamais. Session limitée à 12 heures depuis la connexion, sans
 *    prolongation (déconnexion puis retour ici). Pages, Server Actions ET base
 *    revérifient (lib/auth.ts, is_staff en base : aal2 et 12 heures).
 *  - /commande et l'espace /compte : client connecté, sinon page de connexion
 *    avec retour automatique (panier gardé dans le navigateur).
 *  - pages de connexion / inscription : déjà connecté → Mon compte.
 */
const PUBLIC_ACCOUNT_PAGES = /^\/compte\/(connexion|inscription|mot-de-passe-oublie|confirmer)(\/|$)/;

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const isLogin = pathname === "/admin/login" || pathname.startsWith("/admin/login/");
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return isAdmin ? noindex(response) : response; // site sans base : rien à protéger côté client

  const supabase = createServerClient(url, key, {
    cookieOptions: supabaseCookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });
  const { data, error } = await supabase.auth.getClaims();
  // « Pas de session » est normal (visiteur non connecté) ; le reste est un vrai problème
  if (error && error.name !== "AuthSessionMissingError") {
    console.error("[supabase] proxy : session illisible", { name: error.name, status: error.status, code: error.code, message: error.message });
  }
  const signedIn = Boolean(data?.claims?.sub);

  const redirectTo = (path: string) => {
    const res = NextResponse.redirect(new URL(path, request.url));
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return isAdmin ? noindex(res) : res;
  };

  // --- Administration : l'équipe seulement, avec la double authentification -------------------
  if (isAdmin) {
    const next = safeNext(pathname + search);
    if (!signedIn) return isLogin && pathname === "/admin/login" ? noindex(response) : redirectTo(`/admin/login${next}`);

    const { data: gate, error: gateError } = await supabase.rpc("staff_gate");
    if (gateError) {
      // Base sans la migration 28 : l'admin reste fermé
      console.error("[supabase] proxy : staff_gate indisponible", { code: gateError.code, message: gateError.message });
      return pathname === "/admin/login" ? noindex(response) : redirectTo("/admin/login?erreur=base");
    }
    const g = gate as { member: boolean; aal?: string; factors?: number; session_started_at?: string | null; session_valid?: boolean; ok?: boolean };
    if (!g.member) return pathname === "/admin/login" ? noindex(response) : redirectTo(`/admin/login${next}`);

    // Session de plus de 12 heures (sans prolongation), ou fermée ailleurs (« déconnecter
    // tous mes appareils ») : déconnexion, puis mot de passe et code de nouveau
    if (g.session_valid === false) {
      await supabase.auth.signOut({ scope: "local" });
      if (!g.session_started_at) return redirectTo("/admin/login?deconnecte=1");
      // Depuis l'écran de connexion (minuterie de la page), garder ?fin=1&next=… tels quels
      return redirectTo(isLogin ? `/admin/login${search || "?fin=1"}` : `/admin/login?fin=1${next ? `&${next.slice(1)}` : ""}`);
    }
    // Mot de passe fait, code pas encore : un seul écran possible
    if (g.aal !== "aal2") {
      const step = Number(g.factors ?? 0) > 0 ? "/admin/login/code" : "/admin/login/activation";
      if (pathname === step) return noindex(response);
      const keep = request.nextUrl.searchParams.get("next");
      return redirectTo(`${step}${isLogin ? (keep ? `?next=${encodeURIComponent(keep)}` : "") : next}`);
    }
    if (isLogin) return redirectTo(safeAdminTarget(request.nextUrl.searchParams.get("next")));
    return noindex(response);
  }

  // --- Comptes clients ---------------------------------------------------------------------------
  const isAccountAuthPage = PUBLIC_ACCOUNT_PAGES.test(pathname);
  if (isAccountAuthPage) {
    if (signedIn && /^\/compte\/(connexion|inscription)/.test(pathname)) {
      return redirectTo(safeNextPath(request.nextUrl.searchParams.get("next"), "/compte"));
    }
    return response;
  }
  if (!signedIn) {
    return redirectTo(`/compte/connexion?next=${encodeURIComponent(safeNextPath(pathname + search, "/compte"))}`);
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

/** « ?next=/admin/commandes » pour revenir à la page demandée après la connexion. */
function safeNext(path: string) {
  return path === "/admin" || path.startsWith("/admin/login") ? "" : `?next=${encodeURIComponent(path)}`;
}

/** Même règle que safeAdminPath (lib/auth.ts, serveur seulement). */
function safeAdminTarget(next: string | null) {
  return next && /^\/admin(\/[\w\-/]*)?$/.test(next) && !next.startsWith("/admin/login") ? next : "/admin";
}

/** L'admin ne doit jamais être indexé. */
function noindex(res: NextResponse) {
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

export const config = {
  matcher: ["/admin/:path*", "/commande", "/compte", "/compte/:path*"],
};
