import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { E2E, adminSignIn, createUser, formAlert, passwordKey, runId, service, type TestUser } from "./fixtures";
import { totp } from "./totp";

/**
 * Sécurité de l'admin et des comptes clients, sur la vraie base Supabase :
 *   double authentification (activation imposée, code à chaque connexion,
 *   admin sans code refusé par l'interface ET par l'API, 5 codes faux → blocage),
 *   comptes clients (réservés au propriétaire et au gérant, fiche journalisée,
 *   export avec un nouveau code, suspension), session de 12 heures (rappel,
 *   brouillon, refus au-delà), déconnexion de tous les appareils, cookies HttpOnly,
 *   mode maintenance (commandes refusées par le site et par la base).
 * Comptes e2e-…@example.com, effacés à la fin (global-teardown).
 */

const sb = service();
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const RUN = runId();

let owner: TestUser;
let seller: TestUser;
let client: TestUser;
const errors: string[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  owner = await createUser(sb, "proprio", { role: "owner", fullName: "Propriétaire E2E" });
  seller = await createUser(sb, "vendeur2", { role: "seller", fullName: "Vendeur E2E" });
  client = await createUser(sb, "client2", { fullName: `Cliente Sécurité ${RUN}`, phone: E2E.customerPhone });
});

async function newPage(browser: Browser, mobile = false) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${page.url()} : ${e.message}`));
  return page;
}

/** Comme un attaquant qui connaît le mot de passe : API directe, sans (ou avec) le code. */
async function api(user: TestUser, withCode = false): Promise<SupabaseClient> {
  const c = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email: user.email, password: E2E.password });
  if (error) throw error;
  if (withCode) {
    const { data } = await c.auth.mfa.listFactors();
    const { error: e } = await c.auth.mfa.challengeAndVerify({ factorId: data!.totp[0].id, code: totp(user.secret!) });
    if (e) throw e;
  }
  return c;
}

const denied = (r: { error: { code?: string; message: string } | null }) => {
  expect(r.error, "refus attendu").not.toBeNull();
  expect(r.error!.code).toBe("42501");
  expect(r.error!.message).toMatch(/permission denied/i);
};

async function passwordOnly(page: Page, user: TestUser) {
  await page.goto("/admin/login");
  // Éléments visibles seulement : Next garde la page précédente cachée dans le DOM
  // (même formulaire) après une navigation, ce qui doublerait chaque champ
  await page.getByLabel("E-mail").filter({ visible: true }).fill(user.email);
  await page.getByLabel("Mot de passe", { exact: true }).filter({ visible: true }).fill(E2E.password);
  await page.getByRole("button", { name: "Se connecter" }).filter({ visible: true }).click();
}

test("double authentification : activation imposée, puis code à chaque connexion ; sans code, aucune page", async ({ browser }) => {
  const a = await newPage(browser);
  await adminSignIn(a, owner); // première connexion : QR code, clé, premier code
  expect(owner.secret).toBeTruthy();
  await expect(a).toHaveURL(/\/admin\/?$/);
  await a.context().close();

  const b = await newPage(browser, true);
  await passwordOnly(b, owner);
  await expect(b).toHaveURL(/\/admin\/login\/code/);
  for (const p of ["/admin", "/admin/comptes-clients", "/admin/produits", "/admin/compte"]) {
    await b.goto(p);
    await expect(b, p).toHaveURL(/\/admin\/login\/code/);
  }
  await b.getByLabel("Code à 6 chiffres").fill(totp(owner.secret!));
  await b.getByRole("button", { name: "Valider" }).click();
  await expect(b).toHaveURL(/\/admin\/compte/); // retour à la dernière page demandée
  const { count } = await sb.from("activity_log").select("id", { count: "exact", head: true }).eq("actor_email", owner.email).eq("action", "connexion");
  expect(count).toBeGreaterThanOrEqual(2);
  await b.context().close();
});

test("API directe : visiteur, client connecté et admin sans code reçoivent « permission denied » sur les comptes clients", async () => {
  const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
  const customer = await api(client);
  const adminNoCode = await api(owner);
  for (const c of [anon, customer, adminNoCode]) {
    denied(await c.rpc("admin_customer_accounts_list", {}));
    denied(await c.rpc("admin_customer_account_detail", { p_user: client.id }));
    denied(await c.rpc("admin_customer_accounts_export", {}));
    denied(await c.rpc("admin_new_accounts_stats"));
    denied(await c.rpc("customer_accounts_query", {}));
  }
  // Admin sans code : aucune ligne nulle part, aucune écriture
  expect((await adminNoCode.from("orders").select("id")).data).toEqual([]);
  expect((await adminNoCode.from("activity_log").select("id")).data).toEqual([]);
  const gate = (await adminNoCode.rpc("staff_gate")).data as { aal: string; ok: boolean };
  expect([gate.aal, gate.ok]).toEqual(["aal1", false]);
  expect((await adminNoCode.from("categories").insert({ name: "Pirate", slug: `e2e-pirate-${RUN}` })).error).not.toBeNull();
  // Avec le code : accès
  const adminWithCode = await api(owner, true);
  const ok = await adminWithCode.rpc("admin_customer_accounts_list", { p_q: client.email });
  expect(ok.error).toBeNull();
  expect((ok.data as { user_id: string }[]).map((r) => r.user_id)).toContain(client.id);
});

test("vendeur : aucun accès aux comptes clients (interface et API)", async ({ browser }) => {
  const v = await newPage(browser, true);
  await adminSignIn(v, seller);
  await v.goto("/admin/comptes-clients");
  await expect(v).toHaveURL(/\/admin\/commandes/);
  await v.goto(`/admin/comptes-clients/${client.id}`);
  await expect(v).toHaveURL(/\/admin\/commandes/);
  await expect(v.getByRole("link", { name: /Comptes clients/ })).toHaveCount(0);
  denied(await (await api(seller, true)).rpc("admin_customer_accounts_list", {}));
  await v.context().close();
});

test("comptes clients : liste, fiche journalisée, export avec un nouveau code (code faux refusé)", async ({ browser }) => {
  const a = await newPage(browser);
  await adminSignIn(a, owner);
  await a.goto(`/admin/comptes-clients?q=${encodeURIComponent(client.email)}`);
  await a.getByRole("link", { name: new RegExp(`Cliente Sécurité ${RUN}`) }).first().click();
  await expect(a.getByRole("heading", { level: 1, name: `Cliente Sécurité ${RUN}` })).toBeVisible();
  await expect.poll(async () => (await sb.from("activity_log").select("id", { count: "exact", head: true }).eq("action", "consultation").eq("entity_id", client.id)).count).toBe(1);

  await a.goto(`/admin/comptes-clients?q=${encodeURIComponent(client.email)}`);
  await a.getByRole("button", { name: "Exporter (CSV)" }).click();
  const dialog = a.getByRole("dialog");
  await dialog.getByLabel(/Nouveau code à 6 chiffres/).fill(totp(owner.secret!) === "000000" ? "111111" : "000000");
  await dialog.getByRole("button", { name: "Exporter" }).click();
  await expect(dialog.getByText(/Code incorrect/)).toBeVisible();
  const download = a.waitForEvent("download");
  await dialog.getByLabel(/Nouveau code à 6 chiffres/).fill(totp(owner.secret!));
  await dialog.getByRole("button", { name: "Exporter" }).click();
  const csv = readFileSync(await (await download).path(), "utf8");
  expect(csv).toContain(client.email);
  expect(csv.split("\r\n")[0]).toContain("Total dépensé (FCFA)");
  const { data: exp } = await sb.from("activity_log").select("label").eq("action", "export").eq("actor_email", owner.email);
  expect(exp?.[0]?.label).toBe("1 compte");
  await sb.rpc("staff_auth_succeeded", { p_kind: "code", p_client: owner.id }); // le code faux de ce test
  await a.context().close();
});

test("compte suspendu : connexion refusée, puis réactivé", async ({ browser }) => {
  const a = await newPage(browser);
  await adminSignIn(a, owner);
  await a.goto(`/admin/comptes-clients/${client.id}`);
  await a.getByRole("button", { name: "Suspendre le compte" }).click();
  await a.getByRole("dialog").getByLabel(/Motif/).fill("Test e2e");
  await a.getByRole("dialog").getByRole("button", { name: "Suspendre" }).click();
  await expect(a.getByText(/Compte suspendu le/)).toBeVisible();

  const c = await newPage(browser, true);
  await c.goto("/compte/connexion");
  const form = c.locator("form").filter({ has: c.getByLabel("Mot de passe", { exact: true }) }).first();
  await form.getByLabel("E-mail").fill(client.email);
  await form.getByLabel("Mot de passe", { exact: true }).fill(E2E.password);
  await form.getByRole("button", { name: /Se connecter/ }).click();
  await expect(c.getByText(/Ce compte est suspendu/)).toBeVisible();
  const { error } = await createClient(URL_, ANON, { auth: { persistSession: false } }).auth.signInWithPassword({ email: client.email, password: E2E.password });
  expect(error?.code).toBe("user_banned");

  await a.getByRole("button", { name: "Réactiver le compte" }).click();
  await expect(a.getByText(/Compte suspendu le/)).toHaveCount(0);
  // Après un envoi refusé, le formulaire garde l'e-mail mais vide le mot de passe (action de
  // formulaire React 19) : le client le retape, comme sur un vrai téléphone
  await expect(form.getByLabel("Mot de passe", { exact: true })).toHaveValue("");
  await form.getByLabel("Mot de passe", { exact: true }).fill(E2E.password);
  await form.getByRole("button", { name: /Se connecter/ }).click();
  await c.waitForURL((u) => !u.pathname.startsWith("/compte/connexion"));
  const { data: acts } = await sb.from("activity_log").select("action").eq("entity_id", client.id).in("action", ["suspension", "réactivation"]);
  expect(acts?.map((x) => x.action).sort()).toEqual(["réactivation", "suspension"]);
  await a.context().close();
  await c.context().close();
});

test("5 codes faux : blocage de 15 minutes, même avec le bon code et une session déjà ouverte", async ({ browser }) => {
  const opened = await api(seller, true); // session déjà ouverte ailleurs, avec le code
  expect((await opened.rpc("is_staff")).data).toBe(true);
  const v = await newPage(browser, true);
  await passwordOnly(v, seller);
  await expect(v).toHaveURL(/\/admin\/login\/code/);
  const wrong = totp(seller.secret!) === "000000" ? "111111" : "000000";
  for (let i = 1; i <= 5; i++) {
    await v.getByLabel("Code à 6 chiffres").fill(wrong);
    // Attendre la réponse du serveur : dès le 2e essai, « Code incorrect » est déjà affiché
    // et l'assertion passerait avant que l'essai soit compté
    await Promise.all([
      v.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/admin/login/code")),
      v.getByRole("button", { name: "Valider" }).click(),
    ]);
    await expect(formAlert(v)).toContainText(i < 5 ? /Code incorrect/ : /Trop d'essais : accès bloqué jusqu'à/);
  }
  await v.reload();
  await v.getByLabel("Code à 6 chiffres").fill(totp(seller.secret!));
  await v.getByRole("button", { name: "Valider" }).click();
  await expect(formAlert(v)).toContainText(/Trop d'essais/);
  expect((await opened.rpc("is_staff")).data, "l'autre session perd l'accès pendant le blocage").toBe(false);
  await sb.rpc("staff_auth_succeeded", { p_kind: "code", p_client: seller.id });
  expect((await opened.rpc("is_staff")).data).toBe(true);
  await v.context().close();
});

test("mot de passe admin : 5 erreurs pour un e-mail → blocage", async ({ browser }) => {
  const email = `e2e-inconnu-${RUN}@example.com`;
  const v = await newPage(browser);
  for (let i = 1; i <= 5; i++) {
    await passwordOnly(v, { id: "", email });
    await expect(formAlert(v)).toContainText(i < 5 ? /E-mail ou mot de passe incorrect/ : /Accès bloqué|Trop d'essais/);
  }
  await sb.from("staff_auth_locks").delete().eq("client", passwordKey(email));
  await v.context().close();
});

test("journal des connexions : échecs et réussites visibles du propriétaire seul (heure, appareil, réseau)", async ({ browser }) => {
  // Les deux tests précédents ont produit des échecs : 5 mots de passe (e-mail inconnu), 5 codes (vendeur)
  const a = await newPage(browser);
  await adminSignIn(a, owner);
  await a.goto("/admin/connexions?voir=echecs");
  const unknown = a.getByRole("row").filter({ hasText: `e2e-inconnu-${RUN}@example.com` });
  await expect(unknown.filter({ hasText: "Mot de passe incorrect" }).first()).toBeVisible();
  await expect(unknown.filter({ hasText: "Bloqué (trop d'essais)" }).first()).toBeVisible();
  const sellerRows = a.getByRole("row").filter({ hasText: seller.email });
  await expect(sellerRows.filter({ hasText: "Code à 6 chiffres incorrect" }).first()).toBeVisible();
  await expect(sellerRows.first()).toContainText("Chrome"); // appareil lu par le serveur
  await a.goto("/admin/connexions?voir=reussies");
  await expect(a.getByRole("row").filter({ hasText: owner.email }).filter({ hasText: "Connexion réussie" }).first()).toBeVisible();
  await expect(a.getByRole("row").filter({ hasText: "Mot de passe incorrect" })).toHaveCount(0);
  await a.context().close();

  // Vendeur : ni la page ni l'API ; personne ne modifie le journal
  const v = await newPage(browser);
  await adminSignIn(v, seller);
  await v.goto("/admin/connexions");
  await expect(v).not.toHaveURL(/\/admin\/connexions/);
  await v.context().close();
  const s = await api(seller, true);
  expect((await s.from("staff_login_events").select("id")).data ?? []).toHaveLength(0);
  const o = await api(owner, true);
  expect(((await o.from("staff_login_events").select("id").limit(1)).data ?? []).length).toBe(1);
  expect((await o.from("staff_login_events").delete().gte("id", 0)).error?.message).toMatch(/permission denied/);
  expect((await o.rpc("staff_login_record", { p_email: "x", p_user: null, p_step: "code", p_outcome: "success" })).error?.message).toMatch(/permission denied/);
});

test("session : rappel 15 minutes avant, brouillon gardé à l'heure dite, puis restauré", async ({ browser }) => {
  const a = await newPage(browser);
  await a.clock.install();
  await adminSignIn(a, owner);
  await a.goto("/admin/produits/nouveau");
  await a.getByLabel(/Nom du produit/).first().fill(`Brouillon de session ${RUN}`);
  await a.clock.fastForward("11:46:00");
  await expect(a.getByText(/Votre session se termine à/)).toBeVisible();
  await a.clock.fastForward("00:15:00");
  await expect.poll(() => a.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("admin-session-draft:/admin/produits/nouveau")))).toBe(true);
  // Horloge du navigateur remise à l'heure : le serveur, lui, n'a pas encore atteint 12 heures
  await a.clock.setSystemTime(Date.now());
  await a.goto("/admin/produits/nouveau");
  await a.getByRole("button", { name: "Restaurer le brouillon" }).click();
  await expect(a.getByLabel(/Nom du produit/).first()).toHaveValue(`Brouillon de session ${RUN}`);
  await a.context().close();
});

test("session de plus de 12 heures refusée par le serveur et la base (projet de test avec e2e-horloge.sql)", async ({ browser }) => {
  const probe = await sb.rpc("e2e_age_staff_session", { p_user: owner.id, p_minutes: 0 });
  test.skip(Boolean(probe.error), "supabase/tests/e2e-horloge.sql non installé : règle prouvée par npm run test:sql");
  const a = await newPage(browser);
  await adminSignIn(a, owner);
  const withCode = await api(owner, true);
  expect((await withCode.rpc("is_admin")).data).toBe(true);
  await sb.rpc("e2e_age_staff_session", { p_user: owner.id, p_minutes: 12 * 60 + 5 });
  expect((await withCode.rpc("is_admin")).data, "base : refus au-delà de 12 h").toBe(false);
  denied(await withCode.rpc("admin_customer_accounts_list", {}));
  await a.goto("/admin/commandes");
  await expect(a).toHaveURL(/\/admin\/login\?fin=1/);
  await expect(a.getByText(/Votre session de 12 heures est terminée/)).toBeVisible();
  await a.context().close();
});

test("déconnecter tous mes appareils : l'autre appareil perd l'accès ; cookies HttpOnly", async ({ browser }) => {
  const a = await newPage(browser);
  const b = await newPage(browser, true);
  await adminSignIn(a, owner);
  await adminSignIn(b, owner);
  for (const k of (await a.context().cookies()).filter((x) => x.name.startsWith("sb-"))) expect(k.httpOnly, k.name).toBe(true);
  expect(await a.evaluate(() => document.cookie.includes("sb-"))).toBe(false);
  await a.goto("/admin/compte");
  await expect(a.getByText("Fin de la session")).toBeVisible();
  await a.getByRole("button", { name: "Déconnecter tous mes appareils" }).click();
  await expect(a).toHaveURL(/\/admin\/login\?deconnecte=1/);
  await b.goto("/admin/commandes");
  await expect(b).toHaveURL(/\/admin\/login/);
  await a.context().close();
  await b.context().close();
});

test("équipe : réinitialisation de la double authentification d'un vendeur (code du propriétaire)", async ({ browser }) => {
  const a = await newPage(browser);
  await adminSignIn(a, owner);
  await a.goto("/admin/parametres");
  await a.getByRole("listitem").filter({ hasText: seller.email }).getByRole("button", { name: "Réinitialiser sa double authentification" }).click();
  const dialog = a.getByRole("dialog");
  await dialog.getByLabel(/Nouveau code à 6 chiffres/).fill(totp(owner.secret!));
  await dialog.getByRole("button", { name: "Réinitialiser" }).click();
  await expect(a.getByRole("status").filter({ hasText: "Double authentification réinitialisée" }).first()).toBeVisible();
  const { data: f } = await sb.auth.admin.mfa.listFactors({ userId: seller.id });
  expect(f?.factors ?? []).toHaveLength(0);
  // Le vendeur refait l'activation (nouveau QR code)
  const v = await newPage(browser, true);
  await passwordOnly(v, seller);
  await expect(v).toHaveURL(/\/admin\/login\/activation/);
  await a.context().close();
  await v.context().close();
});

test("mode maintenance : boutique fermée, commandes refusées (site et API), admin accessible, réouverture", async ({ browser }) => {
  const { data: before } = await sb.from("settings").select("value").eq("key", "maintenance").single();
  // Produit commandable sans choix (ni couleur, ni option, ni prix « à partir de » / sur demande) :
  // sinon place_order refuse avant même le contrôle de la maintenance (invalid_variant…)
  const { data: product } = await sb
    .from("products")
    .select("id")
    .eq("is_active", true)
    .gt("stock", 0)
    .gt("price", 0)
    .filter("variants", "eq", "{}")
    .limit(1)
    .single();
  const a = await newPage(browser);
  const site = await newPage(browser, true);
  try {
    await adminSignIn(a, owner);
    await a.goto("/admin/parametres#maintenance");
    await a.getByRole("switch", { name: "Boutique ouverte" }).click();
    await a.getByLabel("Précision (facultatif)").fill(`Inventaire E2E ${RUN}`);
    await a.locator("#maintenance").getByRole("button", { name: "Enregistrer" }).click();
    await expect(a.getByRole("status").filter({ hasText: "Boutique fermée : commandes bloquées" }).first()).toBeVisible();
    // L'admin reste accessible, avec un rappel
    await a.goto("/admin/commandes");
    await expect(a.getByText("Boutique fermée temporairement : les commandes du site sont bloquées.")).toBeVisible();

    // Site : bandeau, page Commande sans formulaire
    await site.goto("/");
    await expect(site.getByText(`Boutique fermée temporairement · Inventaire E2E ${RUN}`)).toBeVisible();
    const login = site.locator("form").filter({ has: site.getByRole("button", { name: "Se connecter" }) });
    await site.goto("/compte/connexion?next=/commande");
    await login.getByLabel("E-mail").fill(client.email);
    await login.getByLabel("Mot de passe", { exact: true }).fill(E2E.password);
    await login.getByRole("button", { name: "Se connecter" }).click();
    await expect(site).toHaveURL(/\/commande$/);
    await expect(site.getByRole("heading", { name: "Boutique fermée temporairement" })).toBeVisible();
    await expect(site.getByRole("button", { name: "Valider la commande" })).toHaveCount(0);

    // API directe avec la session du client : refusée par la base, rien de créé
    const c = await api(client);
    const customer = { name: "Cliente Sécurité", phone: E2E.customerPhone, city: "Bamako", address: "" };
    const items = [{ product_id: product!.id, qty: 1 }];
    const r1 = await c.rpc("place_order", { p_customer: customer, p_items: items, p_delivery: "pickup", p_payment: "cod" });
    expect(r1.error?.message).toMatch(/store_closed/);
    const r2 = await c.rpc("place_order_once", { p_key: crypto.randomUUID(), p_customer: customer, p_items: items, p_delivery: "pickup", p_payment: "cod" });
    expect(r2.error?.message).toMatch(/store_closed/);
    const { count } = await sb.from("orders").select("id", { count: "exact", head: true }).eq("user_id", client.id);
    expect(count).toBe(0);
    // Un client ne peut pas rouvrir la boutique (RLS : aucune ligne modifiée)
    await c.from("settings").update({ value: { enabled: false, message: "" } }).eq("key", "maintenance");
    expect((await sb.from("settings").select("value").eq("key", "maintenance").single()).data!.value).toMatchObject({ enabled: true });

    // Réouverture
    await a.goto("/admin/parametres#maintenance");
    await a.getByRole("switch", { name: "Boutique fermée (commandes bloquées)" }).click();
    await a.locator("#maintenance").getByRole("button", { name: "Enregistrer" }).click();
    await expect(a.getByRole("status").filter({ hasText: "Boutique rouverte : commandes acceptées" }).first()).toBeVisible();
    await site.goto("/");
    await expect(site.getByText("Boutique fermée temporairement")).toHaveCount(0);
  } finally {
    // Jamais laisser la boutique fermée par un test
    await sb.from("settings").update({ value: before?.value ?? { enabled: false, message: "" } }).eq("key", "maintenance");
    await a.context().close();
    await site.context().close();
  }
});

test("aucune erreur JavaScript pendant les parcours de sécurité", async () => {
  expect(errors).toEqual([]);
});
