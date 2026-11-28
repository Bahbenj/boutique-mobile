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
  if (gate.error || session.error || open.error) {
    throw new Error(
      "[e2e] La base Supabase de .env.local n'est pas à jour (dernières migrations absentes) : collez supabase/all-in-one.sql dans Supabase → SQL Editor → Run, puis relancez npm run test:e2e.",
    );
  }
}
