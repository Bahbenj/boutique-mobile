/**
 * Génère, depuis data/products.ts :
 *  - supabase/seed.sql : catégories et produits pour une NOUVELLE installation
 *    (inclus dans all-in-one.sql). « on conflict (slug) do nothing » : ne
 *    remplace jamais une saisie existante, rejouable à volonté.
 *  - supabase/import-fiche-client.sql : import de la fiche remplie par le client
 *    dans une base DÉJÀ installée (upsert par slug), à coller une fois dans le
 *    SQL Editor après all-in-one.sql. Rejouable : un marqueur (settings
 *    « import_fiche_client ») le rend sans effet une fois appliqué, pour ne
 *    jamais écraser le stock ou un prix modifié ensuite dans l'admin.
 * Usage : npm run seed:generate   puis npm run db:all-in-one.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ACCESSORY_WARRANTY, categories, products, retiredProductSlugs, type Product } from "../data/products";

const q = (v: string | null | undefined) => (v == null ? "null" : `'${v.replace(/'/g, "''")}'`);
const num = (v: number | null | undefined) => (v == null ? "null" : String(v));
const arr = (v: string[]) => (v.length ? `array[${v.map(q).join(", ")}]::text[]` : "'{}'::text[]");
const json = (v: unknown) => `${q(JSON.stringify(v))}::jsonb`;
const list = (v: string[]) => v.map(q).join(", ");

const variantsOf = (p: Product) => ({
  ...(p.colors?.length ? { colors: p.colors } : {}),
  ...(p.storage?.length
    ? { storage: p.storage.map((s) => ({ label: s.label, price: s.price, ...(s.oldPrice ? { old_price: s.oldPrice } : {}) })) }
    : {}),
  ...(p.storage?.length && p.optionLabel ? { option_label: p.optionLabel } : {}),
  ...(p.priceFrom ? { price_from: true } : {}),
  ...(p.priceOnRequest ? { price_on_request: true } : {}),
});

/** Insertion d'un produit ; `createdAt` ordonne l'affichage (tout est inséré dans la même transaction). */
const insertProduct = (p: Product, createdAt: string) =>
  `insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
select ${q(p.name)}, ${q(p.slug)}, ${q(p.description)}, (select id from public.categories where slug = ${q(p.category)}), ${q(p.brand)}, ${num(p.price)}, ${num(p.oldPrice)}, ${p.stock}, ${q(p.condition)}, ${q(p.grade)}, ${num(p.battery)}, ${p.isNew}, ${p.isFeatured}, ${p.isActive}, ${q(p.tag)}, ${Boolean(p.freeDelivery)}, ${q(p.imageBg)}, ${arr(p.images.map((i) => i.src))}, ${json(variantsOf(p))}, ${arr(p.highlights)}, ${json(p.specs)}, ${createdAt}`;

const createdAt = (i: number) => `now() + interval '${i} milliseconds'`;

// --- seed.sql (nouvelle installation) --------------------------------------------------

const seed: string[] = [
  "-- Généré par scripts/generate-seed.ts depuis data/products.ts : ne pas modifier à la main.",
  "-- Catégories et produits de la fiche du client : photos du client (public/photos) ou visuels provisoires.",
  "-- Nouvelle installation seulement : un produit ou une catégorie existants ne sont jamais modifiés.",
  "-- Base déjà installée : supabase/import-fiche-client.sql (voir supabase/README.md).",
  "-- Nécessite les migrations 11 (tag, free_delivery, image_bg), 16 (catégories masquées) et 33 (prix « à partir de »).",
  "",
  "insert into public.categories (name, slug, description, image, position, is_active) values",
  categories
    .map((c, i) => `  (${q(c.title)}, ${q(c.slug)}, ${q(c.description)}, ${q(c.image)}, ${i}, ${c.isActive !== false})`)
    .join(",\n") + "\non conflict (slug) do nothing;",
  "",
  ...products.flatMap((p, i) => [`${insertProduct(p, createdAt(i))}\non conflict (slug) do nothing;`, ""]),
];

writeFileSync(join(process.cwd(), "supabase", "seed.sql"), seed.join("\n"));
console.log(`supabase/seed.sql : ${categories.length} catégories, ${products.length} produits`);

// --- import-fiche-client.sql (base déjà installée) ----------------------------------------

/** Catégories des anciens exemples, et leur description d'origine (remplacée seulement si inchangée). */
const OLD_CATEGORY_DESCRIPTIONS: Record<string, string> = {
  smartphones: "Samsung, Tecno et autres marques.",
  "ecouteurs-casques": "Écouteurs sans fil et casques Bluetooth.",
  montres: "Montres connectées pour tous les jours.",
  accessoires: "Chargeurs, chargeurs sans fil et câbles.",
  protections: "Coques et protections d'écran.",
  gadgets: "Loupes d'écran et petits accessoires malins.",
};
const IMPORT_LABEL = "Fiche client du 30/11/2026";

const indent = (s: string) =>
  s
    .split("\n")
    .map((l) => (l ? `  ${l}` : l))
    .join("\n");

/**
 * Versions de l'import (marqueur settings.import_fiche_client.version) :
 *  1. fiche du 30/11/2026 (upsert complet) ;
 *  2. réponses de suivi du même jour : seulement des ajouts ciblés, appliqués aussi
 *     à une base déjà importée en version 1, sans toucher au stock ni aux prix ;
 *  3. visuels provisoires de fournisseurs (public/photos/fournisseurs), posés seulement
 *     sur un produit qui n'a encore que le dessin provisoire ou une ancienne photo connue ;
 *  4. visuels officiels de marques (public/photos/officielles, CREDITS-IMAGES.md), même règle ;
 *  5. images illustratives (public/photos/illustratives, CREDITS-IMAGES.md), même règle ;
 *  6. brouillons masqués (DRAFT_SLUGS) : créés seulement s'ils n'existent pas, jamais modifiés.
 */
const IMPORT_VERSION = 6;

/** Brouillons masqués de la version 6 : nom et prix à confirmer par le client, publiés depuis l'admin. */
const DRAFT_SLUGS = ["ecouteurs-hepu-hp-685", "ecouteurs-hepu-h639", "tablette-ecriture-lcd-rose"];

/** Anciennes photos d'exemple, remplaçables par la version 3 (jamais une photo de l'admin). */
const OLD_SAMPLE_PHOTOS = ["/photos/ecouteurs-conduction-yesido-640.webp", "/photos/station-charge-3en1-627.webp"];

const importBody: string[] = [
  "-- Catégories qui avaient des produits en vente avant l'import",
  "create temp table import_categories_avant on commit drop as",
  "  select distinct category_id from public.products where is_active and category_id is not null;",
  "",
  "-- 1. Catégories : nouvelles insérées après leur voisine ; descriptions d'exemple mises à jour",
];
categories.forEach((c, i) => {
  if (c.slug in OLD_CATEGORY_DESCRIPTIONS) {
    const old = OLD_CATEGORY_DESCRIPTIONS[c.slug];
    if (old !== c.description) {
      importBody.push(`update public.categories set description = ${q(c.description)} where slug = ${q(c.slug)} and description = ${q(old)};`);
    }
    return;
  }
  const prev = categories[i - 1]?.slug;
  const after = prev ? `coalesce((select position from public.categories where slug = ${q(prev)}), -1)` : "-1";
  importBody.push(
    `if not exists (select 1 from public.categories where slug = ${q(c.slug)}) then`,
    `  update public.categories set position = position + 1 where position > ${after};`,
    `  insert into public.categories (name, slug, description, image, position, is_active)`,
    `  values (${q(c.title)}, ${q(c.slug)}, ${q(c.description)}, ${q(c.image)}, ${after} + 1, ${c.isActive !== false});`,
    "end if;",
  );
});

importBody.push(
  "",
  "-- 2. Produits en vente : upsert par slug. Données de la fiche remplacées (nom, prix, stock,",
  "--    couleurs, options, points forts, caractéristiques, catégorie) ; photos, fond, pastille,",
  "--    livraison offerte, mise en avant et « Nouveau » gardés s'ils existent déjà.",
);
products
  .filter((p) => p.isActive)
  .forEach((p, i) => {
    importBody.push(
      `${insertProduct(p, createdAt(i))}
on conflict (slug) do update set
  name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
  price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
  battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
  promo_price = case when products.promo_price < excluded.price then products.promo_price end,
  promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
  promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;`,
    );
  });

const hidden = products.filter((p) => !p.isActive).map((p) => p.slug);
importBody.push(
  "",
  "-- 3. Produits retirés de la vente en attendant le client : masqués, jamais supprimés",
  `update public.products set is_active = false where slug in (${list(hidden)}) and is_active;`,
  "",
  "-- 4. Anciens exemples remplacés : supprimés, sauf s'ils ont déjà été commandés (alors masqués)",
  `delete from public.products p where p.slug in (${list(retiredProductSlugs)})`,
  "  and not exists (select 1 from public.orders o where o.items @> jsonb_build_array(jsonb_build_object('product_id', p.id::text)));",
  `update public.products set is_active = false where slug in (${list(retiredProductSlugs)}) and is_active;`,
  "",
  "-- 5. Catégories devenues vides : masquées (réaffichables dans Admin → Catégories)",
  "update public.categories c set is_active = false",
  "where c.is_active and c.id in (select category_id from import_categories_avant)",
  "  and not exists (select 1 from public.products p where p.category_id = c.id and p.is_active);",
  "",
);

// --- Version 2 : réponses de suivi (ajouts ciblés, rejouables) -------------------------------
const onRequest = products.filter((p) => p.isActive && p.priceOnRequest);
const followUp: string[] = [
  "-- Toujours en vente (réponse du client) : réaffichés en « prix sur demande », commande sur",
  "-- WhatsApp ; prix et stock déjà en base gardés (ni affichés ni commandables)",
  `update public.products set is_active = true, variants = variants || '{"price_on_request": true}'::jsonb`,
  `  where slug in (${list(onRequest.map((p) => p.slug))});`,
  `update public.categories c set is_active = true where c.slug in (${list([...new Set(onRequest.map((p) => p.category))])})`,
  "  and exists (select 1 from public.products p where p.category_id = c.id and p.is_active);",
  "",
  "-- Accessoires (et occasion) : garantie et retour 24 h, ajouté aux points forts s'il manque",
  `update public.products set highlights = array_append(highlights, ${q(ACCESSORY_WARRANTY)})`,
  `  where slug in (${list(products.filter((p) => p.highlights.includes(ACCESSORY_WARRANTY)).map((p) => p.slug))})`,
  `    and not (${q(ACCESSORY_WARRANTY)} = any(highlights));`,
];

/** Photos posées seulement à la place d'un dessin provisoire ou d'une ancienne photo d'exemple. */
function photoUpdates(prefix: string) {
  return products
    .filter((p) => p.images.some((i) => i.src.startsWith(prefix)))
    .flatMap((p) => [
      // Fond : seulement si l'image en a un (sinon photo recadrée), jamais à la place de celui de l'admin
      `update public.products set images = ${arr(p.images.map((i) => i.src))}${p.imageBg ? `, image_bg = coalesce(image_bg, ${q(p.imageBg)})` : ""}`,
      `  where slug = ${q(p.slug)} and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (${arr(OLD_SAMPLE_PHOTOS)}));`,
    ]);
}

const onSale = products.filter((p) => p.isActive).length;
const body: string[] = [
  "if to_regprocedure('public.orders_price_from_guard()') is null or to_regprocedure('public.orders_cod_region_guard()') is null then",
  "  raise exception 'Base pas à jour : collez d''abord supabase/all-in-one.sql (migrations 33 à 36), puis ce fichier.';",
  "end if;",
  "v_version := case",
  "  when not exists (select 1 from public.settings where key = 'import_fiche_client') then 0",
  "  else coalesce((select (value ->> 'version')::integer from public.settings where key = 'import_fiche_client'), 1)",
  "end;",
  `if v_version >= ${IMPORT_VERSION} then`,
  "  raise notice 'Fiche client déjà importée (%) : rien n''a été modifié.', (select value ->> 'applied_at' from public.settings where key = 'import_fiche_client');",
  "  return;",
  "end if;",
  "",
  "-- Historique du stock : motif des ajustements",
  `perform set_config('app.stock_note', ${q(IMPORT_LABEL)}, true);`,
  "",
  "-- Version 1 : import complet de la fiche (base jamais importée)",
  "if v_version < 1 then",
  indent(importBody.join("\n")),
  "end if;",
  "",
  "-- Version 2 : réponses de suivi (aussi sur une base déjà importée)",
  "if v_version < 2 then",
  indent(followUp.join("\n")),
  "end if;",
  "",
  "-- Version 3 : visuels de fournisseurs, seulement à la place d'un dessin provisoire ou d'une",
  "-- ancienne photo d'exemple (une photo déposée dans l'admin n'est jamais remplacée)",
  "if v_version < 3 then",
  indent(
    [
      ...photoUpdates("/photos/fournisseurs/"),
      "-- Écouteurs à conduction d'air : produit vendu blanc, sans marque visible (la marque Yesido",
      "-- ne venait que de l'ancienne photo noire) ; seulement si la valeur d'exemple est restée",
      "update public.products set brand = '' where slug = 'ecouteurs-conduction-air-yesido' and brand = 'Yesido';",
    ].join("\n"),
  ),
  "end if;",
  "",
  "-- Version 4 : visuels officiels de marques (CREDITS-IMAGES.md), même règle",
  "if v_version < 4 then",
  indent(photoUpdates("/photos/officielles/").join("\n")),
  "end if;",
  "",
  "-- Version 5 : images illustratives (CREDITS-IMAGES.md), même règle",
  "if v_version < 5 then",
  indent(photoUpdates("/photos/illustratives/").join("\n")),
  "end if;",
  "",
  "-- Version 6 : brouillons MASQUÉS (nom et prix à confirmer par le client, publication depuis",
  "-- l'admin) ; créés seulement s'ils n'existent pas : un produit déjà là n'est jamais modifié",
  ...products
    .filter((p) => DRAFT_SLUGS.includes(p.slug))
    .flatMap((p, i) => {
      if (p.isActive) throw new Error(`${p.slug} : un brouillon doit rester masqué`);
      return [`${insertProduct(p, createdAt(100 + i))}\non conflict (slug) do nothing;`];
    }),
  "",
  "-- Marqueur : un second passage ne modifie plus rien",
  `insert into public.settings (key, value) values ('import_fiche_client', jsonb_build_object('applied_at', now(), 'source', ${q(IMPORT_LABEL)}, 'version', ${IMPORT_VERSION}))`,
  `on conflict (key) do update set value = public.settings.value || jsonb_build_object('version', ${IMPORT_VERSION}, 'updated_at', now());`,
  "if v_version < 1 then",
  `  raise notice 'Fiche client importée : ${onSale} produits en vente, ${hidden.length} masqués.';`,
  "else",
  `  raise notice 'Mise à jour de suivi appliquée : ${onSale} produits en vente, ${hidden.length} masqués.';`,
  "end if;",
];

const importSql = [
  "-- Généré par scripts/generate-seed.ts depuis data/products.ts : ne pas modifier à la main.",
  "-- =============================================================================",
  `-- IMPORT · ${IMPORT_LABEL} (reference-client/Mobile_Empire_fiche_a_remplir.pdf)`,
  "-- =============================================================================",
  "-- Pour une base DÉJÀ installée (nouvelle installation : seed.sql suffit).",
  "-- Ordre : 1) supabase/all-in-one.sql  2) ce fichier, dans SQL Editor → Run.",
  "-- • Une seule transaction : en cas d'erreur, rien n'est appliqué.",
  "-- • Upsert par slug : un produit existant est mis à jour, sinon créé.",
  "-- • Rejouable : une fois appliqué, un second passage ne modifie rien (marqueur",
  "--   settings « import_fiche_client », avec sa version), pour ne jamais écraser le",
  "--   stock ni un prix changé ensuite dans l'admin. Une base importée dans une",
  "--   version précédente ne reçoit que les ajouts ciblés des versions suivantes.",
  "--   Le stock modifié est inscrit dans l'historique.",
  "-- • Aucun produit commandé n'est supprimé ; les infos de la boutique (WhatsApp,",
  "--   frais de livraison…) ne sont pas touchées par cette partie.",
  "",
  "begin;",
  "",
  "do $import$",
  "declare",
  "  v_version integer;",
  "begin",
  indent(body.join("\n")),
  "end",
  "$import$;",
  "",
  "commit;",
  "",
].join("\n");

writeFileSync(join(process.cwd(), "supabase", "import-fiche-client.sql"), importSql);
console.log(`supabase/import-fiche-client.sql (version ${IMPORT_VERSION}) : ${onSale} produits en vente, ${hidden.length} masqués, ${retiredProductSlugs.length} anciens exemples retirés`);
