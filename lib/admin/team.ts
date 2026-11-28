import "server-only";
import { requireOwner, type StaffRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type TeamMember = {
  userId: string;
  email: string;
  role: StaffRole;
  createdAt: string;
  lastSignIn: string | null;
  isMe: boolean;
  /** Appareils de double authentification activés (null : base sans la migration 28). */
  mfaDevices: number | null;
};

/** Équipe (propriétaire seul) : owner_team (migration 20) et appareils de double authentification (owner_team_mfa, migration 28). */
export async function listTeam(): Promise<{ ok: true; members: TeamMember[] } | { ok: false }> {
  await requireOwner();
  const supabase = await createClient();
  const [{ data, error }, mfa] = await Promise.all([supabase.rpc("owner_team"), supabase.rpc("owner_team_mfa")]);
  if (error) return { ok: false };
  const devices = new Map(((mfa.data ?? []) as { user_id: string; factors: number }[]).map((x) => [x.user_id, Number(x.factors)]));
  return {
    ok: true,
    members: ((data ?? []) as Record<string, unknown>[]).map((m) => ({
      userId: String(m.user_id),
      email: String(m.email ?? ""),
      role: m.role as StaffRole,
      createdAt: String(m.created_at),
      lastSignIn: (m.last_sign_in_at as string | null) ?? null,
      isMe: m.is_me === true,
      mfaDevices: mfa.error ? null : (devices.get(String(m.user_id)) ?? 0),
    })),
  };
}
