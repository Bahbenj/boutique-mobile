#!/usr/bin/env node
/**
 * Réinitialiser la double authentification d'un membre de l'équipe (téléphone
 * perdu, y compris celui du propriétaire). À lancer PAR UNE PERSONNE, depuis le
 * serveur (ou l'ordinateur qui a la clé secrète), jamais par le site :
 *
 *   node scripts/reinitialiser-double-auth.mjs adresse@exemple.com
 *
 * Effet : appareils effacés, toutes ses sessions fermées, blocage levé, ligne au
 * journal d'activité (« serveur »). À sa prochaine connexion (mot de passe), le
 * membre active un nouvel appareil (QR code). Seuls les comptes de la table
 * admins sont concernés ; un compte client est refusé.
 *
 * Clé : SUPABASE_SERVICE_ROLE_KEY et NEXT_PUBLIC_SUPABASE_URL, lues dans
 * l'environnement, sinon dans /srv/mobile-empire/shared/.env.production, sinon
 * dans .env.local du dossier courant. Ne transmettez jamais cette clé.
 */
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

const email = (process.argv[2] ?? "").trim().toLowerCase();
const yes = process.argv.includes("--oui");
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Usage : node scripts/reinitialiser-double-auth.mjs adresse@exemple.com");
  process.exit(2);
}

// Variables : environnement, puis fichiers de secrets (sans jamais les afficher)
for (const file of ["/srv/mobile-empire/shared/.env.production", ".env.local"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(NEXT_PUBLIC_SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)\s*=\s*"?([^"\s#]+)"?/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("✗ NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY introuvable (environnement, .env.production du serveur ou .env.local).");
  process.exit(1);
}

if (!yes) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  console.log(`Réinitialiser la double authentification de ${email} ?`);
  console.log("Ses appareils seront effacés et toutes ses sessions fermées. Vérifiez d'abord son identité (appel, en personne).");
  const again = (await rl.question("Retapez l'adresse e-mail pour confirmer : ")).trim().toLowerCase();
  rl.close();
  if (again !== email) {
    console.error("✗ Adresse différente : rien n'a été modifié.");
    process.exit(1);
  }
}

const res = await fetch(`${url}/rest/v1/rpc/service_reset_staff_mfa`, {
  method: "POST",
  headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  body: JSON.stringify({ p_email: email }),
});
const body = await res.json().catch(() => ({}));
if (!res.ok) {
  const msg = String(body.message ?? res.statusText);
  console.error(
    msg.includes("not_found")
      ? `✗ ${email} n'est pas membre de l'équipe (table admins) : rien n'a été modifié.`
      : msg.includes("Could not find the function")
        ? "✗ La base n'est pas à jour : exécutez supabase/all-in-one.sql (migration 28)."
        : `✗ Échec : ${msg}`,
  );
  process.exit(1);
}
console.log(`✓ Double authentification de ${email} réinitialisée. À sa prochaine connexion, il activera un nouvel appareil.`);
