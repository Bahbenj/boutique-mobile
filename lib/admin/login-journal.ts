import "server-only";
import { headers } from "next/headers";
import { requestKey } from "@/lib/request-key";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Journal des connexions à l'admin (migration 32) : chaque essai, réussi ou non,
 * avec l'heure, l'appareil et le réseau (IP tronquée). Lu par le propriétaire
 * (/admin/connexions). Écrit avec la clé de service ; une panne du journal
 * n'empêche jamais de se connecter.
 */

export type LoginStep = "password" | "code";
export type LoginOutcome = "success" | "password_ok" | "bad_password" | "bad_code" | "locked" | "not_staff" | "robot";

/** « Chrome · Android », « Safari · iPhone »… (User-Agent lu par le serveur, jamais stocké en entier). */
export function describeDevice(ua: string) {
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /CrOS/.test(ua)
              ? "Chromebook"
              : /Linux/.test(ua)
                ? "Linux"
                : "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS/.test(ua)
          ? "Firefox"
          : /Chrome\/|CriOS/.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : /curl|python|node|axios|Go-http|wget/i.test(ua)
                ? "Script (pas un navigateur)"
                : "";
  return [browser, os].filter(Boolean).join(" · ") || "Appareil inconnu";
}

/** Réseau sans l'adresse complète : 196.200.12.x (IPv4), 2c0f:f0b8:12:34::x (IPv6). */
export function ipHint(ip: string | null | undefined) {
  const v = (ip ?? "").trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v)) return v.split(".").slice(0, 3).join(".") + ".x";
  if (v.includes(":")) return v.split(":").slice(0, 4).join(":") + "::x";
  return "";
}

export async function recordLogin(e: { email: string; userId?: string | null; step: LoginStep; outcome: LoginOutcome }) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const h = await headers();
    const ip = h.get("x-real-ip")?.trim() || h.get("x-forwarded-for")?.split(",")[0]?.trim();
    const { error } = await createServiceClient().rpc("staff_login_record", {
      p_email: e.email.slice(0, 200),
      p_user: e.userId ?? null,
      p_step: e.step,
      p_outcome: e.outcome,
      p_device: describeDevice(h.get("user-agent") ?? ""),
      p_ip_hint: ipHint(ip),
      p_client: (await requestKey("admin-login-journal")) ?? "",
    });
    // Base sans la migration 32 : rien à faire (le journal apparaîtra après la mise à jour)
    if (error && error.code !== "PGRST202") console.error("[journal des connexions] écriture impossible", error.message);
  } catch (err) {
    console.error("[journal des connexions] écriture impossible", err instanceof Error ? err.message : err);
  }
}
