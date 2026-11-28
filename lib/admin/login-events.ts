import "server-only";
import { requireOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { LoginOutcome, LoginStep } from "./login-journal";

export type LoginEvent = {
  id: number;
  created_at: string;
  email: string;
  user_id: string | null;
  step: LoginStep;
  outcome: LoginOutcome;
  device: string;
  ip_hint: string;
};

export const loginFilters = { toutes: "Toutes", echecs: "Échecs", reussies: "Réussies" } as const;
export type LoginFilter = keyof typeof loginFilters;
const FAILURES: LoginOutcome[] = ["bad_password", "bad_code", "locked", "not_staff", "robot"];

/** Journal des connexions à l'admin (propriétaire seul, RLS, migration 32) : 300 dernières lignes. */
export async function listLoginEvents(filter: LoginFilter) {
  await requireOwner();
  const supabase = await createClient();
  let query = supabase
    .from("staff_login_events")
    .select("id, created_at, email, user_id, step, outcome, device, ip_hint")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(300);
  if (filter === "echecs") query = query.in("outcome", FAILURES);
  if (filter === "reussies") query = query.eq("outcome", "success");
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const [{ data, error }, failed] = await Promise.all([
    query,
    supabase.from("staff_login_events").select("id", { count: "exact", head: true }).in("outcome", FAILURES).gte("created_at", since),
  ]);
  if (error) return { ready: false, events: [] as LoginEvent[], failed24h: 0 };
  return { ready: true, events: (data ?? []) as LoginEvent[], failed24h: failed.count ?? 0 };
}
