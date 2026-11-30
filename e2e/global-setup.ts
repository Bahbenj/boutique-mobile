import { service } from "./fixtures";

/**
 * Avant les parcours : la base doit avoir les dernières migrations (double
 * authentification de l'admin, migration 28 ; session de 12 heures, 29 ; anti-doublon, 30 ;
 * maintenance, 31). Sinon l'admin reste fermé et les parcours échoueraient sans explication.
 */
export default async function globalSetup() {
  const sb = service();
  const gate = await sb.rpc("staff_gate");
  const session = await sb.rpc("staff_session_hours");
  const open = await sb.rpc("store_open"); // migration 31 (maintenance) ; 30 (anti-doublon) la précède
  // staff_gate n'est exécutable que par une session (GRANT à authenticated) : sur les projets
  // Supabase récents, la clé de service reçoit « permission denied » (42501), preuve qu'elle existe.
  const gateMissing = gate.error && gate.error.code !== "42501";
  if (gateMissing || session.error || open.error) {
    throw new Error(
      "[e2e] La base Supabase de .env.local n'est pas à jour (dernières migrations absentes) : collez supabase/all-in-one.sql dans Supabase → SQL Editor → Run, puis relancez npm run test:e2e.",
    );
  }
}
