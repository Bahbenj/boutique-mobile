/**
 * Comptes clients (admin) : filtres de l'URL, tri, libellés. Partagé navigateur /
 * serveur. Les données viennent de admin_customer_accounts_list (migration 27).
 */
export const ACCOUNTS_PER_PAGE = 25;

/** Tri (libellés courts : ils tiennent dans une liste de 160 px à 360 px). */
export const accountSorts = {
  recent: "Plus récents",
  connexion: "Connexion",
  depenses: "Dépenses",
  commandes: "Commandes",
  nom: "Nom A → Z",
} as const;
export type AccountSort = keyof typeof accountSorts;

export const accountFilterOptions = {
  methode: { label: "Inscription", all: "Inscription", options: { email: "Par e-mail", google: "Par Google" } },
  confirme: { label: "E-mail confirmé", all: "E-mail", options: { oui: "Confirmé", non: "Non confirmé" } },
  statut: { label: "Statut", all: "Statut", options: { actif: "Actif", suspendu: "Suspendu" } },
  commandes: { label: "Commandes", all: "Commandes", options: { avec: "Avec commande", sans: "Sans commande" } },
} as const;
export type AccountFilterKey = keyof typeof accountFilterOptions;

export type AccountFilters = {
  q?: string;
  methode?: "email" | "google";
  confirme?: "oui" | "non";
  statut?: "actif" | "suspendu";
  commandes?: "avec" | "sans";
  tri: AccountSort;
  page: number;
};

const pick = <T extends string>(v: unknown, allowed: readonly T[]) => (typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : undefined);

export function parseAccountFilters(sp: Record<string, string | string[] | undefined>): AccountFilters {
  return {
    q: typeof sp.q === "string" && sp.q.trim() ? sp.q.trim().slice(0, 60) : undefined,
    methode: pick(sp.methode, ["email", "google"] as const),
    confirme: pick(sp.confirme, ["oui", "non"] as const),
    statut: pick(sp.statut, ["actif", "suspendu"] as const),
    commandes: pick(sp.commandes, ["avec", "sans"] as const),
    tri: pick(sp.tri, Object.keys(accountSorts) as AccountSort[]) ?? "recent",
    page: Math.min(1000, Math.max(1, Number(sp.page) || 1)),
  };
}

/** Arguments de la fonction SQL (sans pagination). */
export const accountRpcArgs = (f: AccountFilters) => ({
  p_q: f.q ?? null,
  p_provider: f.methode ?? null,
  p_confirmed: f.confirme ? f.confirme === "oui" : null,
  p_suspended: f.statut ? f.statut === "suspendu" : null,
  p_has_orders: f.commandes ? f.commandes === "avec" : null,
  p_sort: f.tri,
});

export type AccountRow = {
  userId: string;
  email: string;
  fullName: string;
  phone: string | null;
  provider: "email" | "google";
  emailConfirmed: boolean;
  createdAt: string;
  lastSignIn: string | null;
  ordersCount: number;
  totalSpent: number;
  suspended: boolean;
};

export const toAccountRow = (r: Record<string, unknown>): AccountRow => ({
  userId: String(r.user_id),
  email: String(r.email ?? ""),
  fullName: String(r.full_name ?? ""),
  phone: (r.phone as string | null) ?? null,
  provider: r.provider === "google" ? "google" : "email",
  emailConfirmed: r.email_confirmed === true,
  createdAt: String(r.created_at),
  lastSignIn: (r.last_sign_in_at as string | null) ?? null,
  ordersCount: Number(r.orders_count ?? 0),
  totalSpent: Number(r.total_spent ?? 0),
  suspended: r.suspended === true,
});

export const accountDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Bamako" });
export const accountDateTime = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Bamako" });
