import "server-only";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ACCOUNTS_PER_PAGE, accountRpcArgs, toAccountRow, type AccountFilters, type AccountRow } from "./accounts-shared";

/**
 * Comptes clients (propriétaire et gérant). Lecture par fonctions SQL réservées
 * (is_admin + double authentification, migrations 27-28) : aucune table de
 * comptes n'est lisible directement, ni par la clé publique ni par un client.
 */

export async function listAccounts(f: AccountFilters): Promise<{ ready: boolean; rows: AccountRow[]; total: number; page: number }> {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_customer_accounts_list", {
    ...accountRpcArgs(f),
    p_limit: ACCOUNTS_PER_PAGE,
    p_offset: (f.page - 1) * ACCOUNTS_PER_PAGE,
  });
  if (error) return { ready: false, rows: [], total: 0, page: f.page };
  const raw = (data ?? []) as Record<string, unknown>[];
  return { ready: true, rows: raw.map(toAccountRow), total: Number(raw[0]?.total_count ?? 0), page: f.page };
}

export type AccountDetail = {
  account: {
    user_id: string;
    email: string;
    full_name: string;
    phone: string | null;
    provider: string;
    email_confirmed: boolean;
    created_at: string;
    last_sign_in_at: string | null;
    zone_id: string | null;
    city: string;
    address: string;
    cgv_accepted_at: string | null;
    suspended_at: string | null;
    suspended_reason: string | null;
    suspended_by: string | null;
  };
  addresses: { id: string; label: string; recipient_name: string; phone: string; zone: string | null; city: string; address: string; instructions: string; lat: number | null; lng: number | null; is_default: boolean }[];
  orders: { id: string; number: string; status: string; total: number; created_at: string }[];
  reviews: { id: string; product: string; product_slug: string; rating: number; title: string; status: string; created_at: string }[];
  repairs: { id: string; number: string; device: string; status: string; quote_amount: number | null; created_at: string }[];
};

/** Fiche d'un compte. Chaque ouverture est inscrite au journal d'activité (« consultation »). */
export async function getAccountDetail(userId: string): Promise<AccountDetail | null> {
  await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_customer_account_detail", { p_user: userId });
  if (error || !data) return null;
  const d = data as AccountDetail;
  return { ...d, orders: d.orders.map((o) => ({ ...o, total: Number(o.total) })) };
}

/** Nouveaux comptes (tableau de bord) ; null si la base n'a pas la migration 27. */
export async function getNewAccountsStats() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_new_accounts_stats");
  const r = (data as Record<string, unknown>[] | null)?.[0];
  if (error || !r) return null;
  return { today: Number(r.today), week: Number(r.week), month: Number(r.month), total: Number(r.total) };
}
