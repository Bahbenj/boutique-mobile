import { expect, test, type Page } from "@playwright/test";
import { E2E, createUser, runId, service } from "./fixtures";

/**
 * Téléphones d'entrée de gamme (360 × 640) et récents (390 × 844) : aucune page
 * principale ne défile en largeur, le menu s'ouvre, la fiche garde le prix et le
 * bouton d'achat sous le pouce, et le parcours « choisir un produit, l'ajouter au
 * panier, commander » va jusqu'au bout. Produit et catégorie e2e-… créés par la clé
 * de service, effacés à la fin (global-teardown).
 */
const sb = service();
const RUN = runId();
const SIZES = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
] as const;
let slug = "";
let customer: { id: string; email: string };

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  customer = await createUser(sb, "mobile", { fullName: "Client Mobile", phone: E2E.customerPhone });
  const { data: cat, error: e1 } = await sb
    .from("categories")
    .insert({ name: `E2E Mobile ${RUN}`, slug: `${E2E.slugPrefix}mobile-${RUN}`, position: 99 })
    .select("id")
    .single();
  if (e1) throw e1;
  slug = `${E2E.slugPrefix}mobile-${RUN}-produit`;
  const { error: e2 } = await sb.from("products").insert({ name: `E2E Mobile ${RUN}`, slug, category_id: cat.id, price: 1500, stock: 5, description: "Produit de test mobile." });
  if (e2) throw e2;
});

for (const size of SIZES) {
  test(`${size.width}×${size.height} : aucune page principale ne défile en largeur, le menu s'ouvre`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: size, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    for (const path of ["/", "/boutique", `/produit/${slug}`, "/contact", "/cgv", "/confidentialite", "/reparation", "/compte/connexion"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle").catch(() => {});
      expect(await overflow(page), `${path} défile en largeur`).toBeLessThanOrEqual(0);
    }
    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Menu" });
    await toggle.click();
    const menu = page.locator("#mobile-menu");
    await expect(menu.getByRole("link", { name: "Boutique" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Fermer" }).first()).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await ctx.close();
  });
}

test("360×640 : fiche (prix et « Ajouter » visibles dès l'ouverture), panier, commande", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: SIZES[0], isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(`/produit/${slug}`);
  // Barre d'achat fixe : le bloc d'achat est sous la photo, hors de l'écran
  const add = page.getByRole("button", { name: /^Ajouter E2E Mobile .* au panier$/ });
  await expect(add).toBeVisible();
  await expect(add).toBeInViewport();
  await add.click();
  const drawer = page.getByRole("dialog", { name: /panier/i });
  await expect(drawer).toBeVisible();
  const order = drawer.getByRole("link", { name: "Commander" });
  await expect(order).toBeInViewport();
  await order.click();

  await expect(page).toHaveURL(/\/compte\/connexion\?next=%2Fcommande/);
  const login = page.locator("form").filter({ has: page.getByRole("button", { name: "Se connecter" }) });
  await login.getByLabel("E-mail").fill(customer.email);
  await login.getByLabel("Mot de passe", { exact: true }).fill(E2E.password);
  await login.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/commande$/);
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await page.getByLabel("Nom et prénom").fill("Client Mobile");
  await page.getByLabel("Téléphone").first().fill("70 00 00 01");
  await page.getByLabel("Région / commune").selectOption({ index: 1 });
  await page.getByLabel("Ville").fill("Kalaban Coura");
  await page.getByLabel("Adresse (rue, numéro, repère)").fill("Rue 45, porte 12");
  const save = page.getByLabel("Enregistrer cette adresse dans mon carnet");
  if (await save.isChecked()) await save.uncheck();
  const popup = ctx.waitForEvent("page", { timeout: 10_000 }).catch(() => null);
  await page.getByRole("button", { name: "Valider la commande" }).click();
  await expect(page.getByRole("heading", { name: /Commande CMD-\d+ enregistrée/ })).toBeVisible({ timeout: 30_000 });
  await (await popup)?.close();
  const { count } = await sb.from("orders").select("id", { count: "exact", head: true }).eq("user_id", customer.id);
  expect(count).toBe(1);
  await ctx.close();
});
