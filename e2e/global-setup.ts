import { service } from "./fixtures";

/**
 * Avant les parcours : la base doit avoir les dernières migrations (double
 * authentification de l'admin, migration 28 ; session de 12 heures, migration 29). Sinon l'admin reste fermé et les parcours échoueraient sans explication.
 */
export default async function globalSetup() {
  const sb = service();
  const gate = await sb.rpc("staff_gate");
  const session = await sb.rpc("staff_session_hours");
  if (gate.error || session.error) {
    throw new Error(
      "[e2e] La base Supabase de .env.local n'est pas à jour (migrations 27 à 29 absentes) : collez supabase/all-in-one.sql dans Supabase → SQL Editor → Run, puis relancez npm run test:e2e.",
    );
  }
}
