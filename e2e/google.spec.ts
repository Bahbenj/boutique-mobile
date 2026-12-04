import { expect, test } from "@playwright/test";
import { E2E, createUser, formAlert, service } from "./fixtures";

/**
 * Connexion des clients avec Google, sans compte Google : bouton selon
 * GOOGLE_AUTH_ENABLED, départ vers Google (ou message « indisponible » si Google
 * n'est pas activé dans Supabase), messages de retour, et règles de la route de
 * retour /compte/confirmer (compte suspendu refusé, profil recréé s'il manque).
 * Lancer avec GOOGLE_AUTH_ENABLED=1 pour vérifier le bouton et le départ vers Google.
 */
const enabled = process.env.GOOGLE_AUTH_ENABLED?.trim() === "1";

async function googleOnInSupabase() {
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "" } });
  return ((await res.json()) as { external?: { google?: boolean } }).external?.google === true;
}

test("Google : bouton sur la connexion et l'inscription selon GOOGLE_AUTH_ENABLED", async ({ page }) => {
  for (const path of ["/compte/connexion?next=/commande", "/compte/inscription?next=/commande"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continuer avec Google" })).toHaveCount(enabled ? 1 : 0);
  }
});

test("Google : départ vers Google en gardant « next », ou message si Google n'est pas activé dans Supabase", async ({ page }) => {
  test.skip(!enabled, "GOOGLE_AUTH_ENABLED absente : bouton masqué (vérifié par le test précédent)");
  await page.goto("/compte/connexion?next=/commande");
  if (await googleOnInSupabase()) {
    // Supabase activé : le navigateur part vers /auth/v1/authorize (puis Google), interrompu ici
    const authorize = page.waitForRequest((r) => r.url().includes("/auth/v1/authorize"));
    await page.route("**/auth/v1/authorize**", (route) => route.abort());
    await page.getByRole("button", { name: "Continuer avec Google" }).click();
    const url = new URL((await authorize).url());
    expect(url.searchParams.get("provider")).toBe("google");
    expect(url.searchParams.get("redirect_to")).toMatch(/\/compte\/confirmer\?next=%2Fcommande$/);
  } else {
    await page.getByRole("button", { name: "Continuer avec Google" }).click();
    await expect(page).toHaveURL(/erreur=google-indisponible/);
    await expect(formAlert(page).filter({ hasText: "La connexion avec Google n'est pas disponible pour le moment." }).first()).toBeVisible();
    await expect(page.getByLabel("Mot de passe", { exact: true })).toBeVisible();
  }
});

test("Google : messages clairs au retour (annulé, e-mail déjà inscrit, suspendu, indisponible, lien expiré)", async ({ page }) => {
  const cases: [string, RegExp][] = [
    ["error=access_denied&error_description=The+user+denied+access", /Connexion avec Google annulée/],
    ["error=server_error&error_code=email_exists&error_description=Email+already+exists", /déjà un compte créé avec un mot de passe/],
    ["error=access_denied&error_code=user_banned&error_description=User+is+banned", /Ce compte est suspendu/],
    ["error=invalid_request&error_code=validation_failed&error_description=Unsupported+provider%3A+provider+is+not+enabled", /n'est pas disponible pour le moment/],
    ["error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired", /n'est plus valable/],
  ];
  for (const [query, message] of cases) {
    await page.goto(`/compte/confirmer?next=/commande&${query}`);
    await expect(page).toHaveURL(/\/compte\/connexion\?erreur=.+&next=%2Fcommande/);
    await expect(formAlert(page).filter({ hasText: message }).first()).toBeVisible();
  }
});

test("retour de connexion : compte suspendu refusé (session fermée), profil recréé s'il manque", async ({ page }) => {
  const sb = service();
  const magic = async (email: string) => {
    const { data, error } = await sb.auth.admin.generateLink({ type: "magiclink", email });
    if (error || !data.properties?.hashed_token) throw new Error(`Lien de connexion impossible : ${error?.message}`);
    return `/compte/confirmer?token_hash=${data.properties.hashed_token}&type=magiclink&next=%2Fcommande`;
  };

  // Compte marqué suspendu dans son profil : la route de retour referme la session
  const suspended = await createUser(sb, "google-suspendu", { fullName: "Client Suspendu", phone: E2E.customerPhone });
  const { error: e1 } = await sb.from("profiles").update({ suspended_at: new Date().toISOString() }).eq("id", suspended.id);
  expect(e1).toBeNull();
  await page.goto(await magic(suspended.email));
  await expect(page).toHaveURL(/erreur=suspendu/);
  await expect(formAlert(page).filter({ hasText: /Ce compte est suspendu/ }).first()).toBeVisible();
  await page.goto("/compte");
  await expect(page).toHaveURL(/\/compte\/connexion/); // aucune session gardée

  // Profil absent : recréé vide, puis « Bienvenue » (nom, téléphone, CGV)
  const fresh = await createUser(sb, "google-sans-profil", { fullName: "Client Sans Profil" });
  await sb.from("profiles").delete().eq("id", fresh.id);
  await page.goto(await magic(fresh.email));
  await expect(page).toHaveURL(/\/compte\/completer\?next=%2Fcommande/);
  const { data: profile } = await sb.from("profiles").select("id").eq("id", fresh.id).maybeSingle();
  expect(profile?.id).toBe(fresh.id);
});
