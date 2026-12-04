// npm run test:sql : rejoue supabase/all-in-one.sql deux fois sur un Postgres en mémoire
// (PGlite, schémas auth et storage simulés) puis vérifie règles, droits et limites.
// Teste supabase/all-in-one.sql sur un Postgres en mémoire (PGlite), avec des
// schémas Supabase simulés, puis vérifie place_order (prix, stock, livraison offerte).
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { supabaseMock } from "./supabase-mock.mjs";
import assert from "node:assert/strict";

const sql = readFileSync(process.argv[2], "utf8");
// Les séries historiques testent les règles sur l'ancien catalogue d'exemple (montre à
// 25 000 FCFA, batterie à 4 coloris…), figé dans tests/catalogue-historique.sql : elles
// rejouent les migrations de all-in-one.sql sans son seed.sql, puis ce catalogue.
// Le catalogue de la fiche client (seed.sql) et son import sont testés à la fin du fichier.
const SEED_BANNER = /\n-- #+\n-- # seed\.sql\n-- #+\n/;
assert.match(sql, SEED_BANNER, "all-in-one.sql : section seed.sql introuvable");
const migrationsSql = `${sql.split(SEED_BANNER)[0]}\ncommit;\n`;
const historique = readFileSync(new URL("./catalogue-historique.sql", import.meta.url), "utf8");
const db = new PGlite();
// Les séries historiques passent des dizaines de commandes avec le même compte :
// la limite de la migration 26 est coupée pour elles, puis testée à part (fin du fichier).
let rateGuard = false;
// Même chose pour le refus du paiement à la livraison en région (migration 36) : les séries
// historiques paient à la livraison vers Kayes ; il est testé à part (série migration 36).
let codRegionGuard = false;
const load = async () => {
  await db.exec(migrationsSql);
  await db.exec(historique);
  if (!rateGuard) await db.exec("alter table public.orders disable trigger orders_rate_guard");
  if (!codRegionGuard) await db.exec("alter table public.orders disable trigger orders_cod_region_guard");
};

await db.exec(supabaseMock);

const t0 = Date.now();
await load();
console.log(`migrations de all-in-one.sql et ancien catalogue d'exemple appliqués (${Date.now() - t0} ms)`);
// Rejouable : deuxième passage sans erreur ni doublon
await load();
const count = async (q) => Number((await db.query(q)).rows[0].n);
assert.equal(await count("select count(*) as n from public.products"), 11, "11 produits");
assert.equal(await count("select count(*) as n from public.categories"), 6, "6 catégories");
console.log("rejouable : OK (11 produits, 6 catégories après deux passages)");

// Client de test confirmé : utilisateur par défaut des commandes (place_order exige un compte)
const BASE = "00000000-0000-0000-0000-0000000000c1";
await db.query("insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, 'client.test@exemple.ml', now(), '{\"full_name\":\"Client Test\",\"phone\":\"76123456\"}')", [BASE]);
await db.exec(`select set_config('test.uid', '${BASE}', false)`);

const sb = (await db.query("select id, price, stock, tag, free_delivery, image_bg from public.products where slug = 'casque-bluetooth-super-bass'")).rows[0];
assert.equal(sb.tag, "Promo");
assert.equal(sb.free_delivery, true);
const watch = (await db.query("select id, price, stock, image_bg from public.products where slug = 'montre-connectee-yesido-io22'")).rows[0];
assert.equal(watch.image_bg, "#ffffff");
const batt = (await db.query("select id, variants from public.products where slug = 'mini-batterie-porte-cles'")).rows[0];
console.log("colonnes promo / livraison offerte / fond : OK");

const order = async (items, delivery = "home", zone = "bamako-commune-1", payment = "cod") => {
  const customer = { name: "Client Test", phone: "76123456", zone_id: zone, city: "Bamako", address: "Rue test, porte 12", note: "" };
  const r = await db.query("select * from public.place_order($1::jsonb, $2::jsonb, $3, $4)", [JSON.stringify(customer), JSON.stringify(items), delivery, payment]);
  const o = (await db.query("select number, subtotal, delivery_fee, total, region, items from public.orders where id = $1", [r.rows[0].order_id])).rows[0];
  return { ...r.rows[0], ...o };
};
const fail = async (p, code) => {
  await assert.rejects(p, (e) => e.message.includes(code), `erreur attendue : ${code}`);
};

// 1. Montre seule, livrée Commune I : frais de zone (1 500), prix relu en base
const o1 = await order([{ product_id: watch.id, qty: 2, color: "", storage: "" }]);
assert.equal(Number(o1.subtotal), 50000);
assert.equal(Number(o1.delivery_fee), 1500);
assert.equal(Number(o1.total), 51500);
assert.match(o1.number, /\S/);
assert.equal((await db.query("select stock from public.products where id = $1", [watch.id])).rows[0].stock, watch.stock - 2);
console.log(`commande ${o1.number} : 2 montres, 50 000 + 1 500 livraison, stock ${watch.stock} → ${watch.stock - 2} : OK`);

// 2. Avec le casque Super Bass : livraison offerte sur toute la commande
const o2 = await order([{ product_id: watch.id, qty: 1 }, { product_id: sb.id, qty: 1 }], "home", "kayes");
assert.equal(Number(o2.subtotal), 35000);
assert.equal(Number(o2.delivery_fee), 0);
console.log(`commande ${o2.number} : montre + casque Super Bass vers Kayes, livraison offerte : OK`);

// 3. Variante obligatoire : la batterie a 4 coloris
await fail(order([{ product_id: batt.id, qty: 1 }]), "invalid_variant");
const o3 = await order([{ product_id: batt.id, qty: 1, color: "Rose" }], "pickup");
assert.equal(Number(o3.delivery_fee), 0);
assert.equal(o3.items[0].color, "Rose");
console.log(`commande ${o3.number} : batterie rose, retrait en magasin : OK ; sans coloris → invalid_variant : OK`);

// 4. Refus : stock, zone désactivée, paiement désactivé, prix non modifiable par le client
await fail(order([{ product_id: watch.id, qty: 20 }]), "insufficient_stock");
await fail(order([{ product_id: watch.id, qty: 1 }], "home", "kidal"), "invalid_zone");
await fail(order([{ product_id: watch.id, qty: 1 }], "home", "bamako-commune-1", "orange_money"), "invalid_payment");
const o4 = await order([{ product_id: watch.id, qty: 1, price: 1 }]);
assert.equal(Number(o4.subtotal), 25000, "le prix envoyé par le client est ignoré");
console.log("refus stock / zone inactive / paiement désactivé, prix client ignoré : OK");

// 5. Droits : anon et authenticated ne peuvent pas appeler place_order
const grants = (await db.query("select grantee from information_schema.routine_privileges where routine_name = 'place_order'")).rows.map((r) => r.grantee);
assert.ok(grants.includes("authenticated") && !grants.includes("anon") && !grants.includes("service_role"));
console.log(`place_order exécutable par : ${[...new Set(grants)].join(", ")} : OK`);
console.log("TOUS LES TESTS SQL PASSENT");

// ===================== (a) Commandes : historique et droits =====================
const hist = async (orderId) => (await db.query("select from_status, to_status, changed_by_email from public.order_status_history where order_id = $1 order by id", [orderId])).rows;
const id1 = (await db.query("select id from public.orders where number = $1", [o1.number])).rows[0].id;
let h = await hist(id1);
assert.equal(h.length, 1);
assert.equal(h[0].from_status, null);
assert.equal(h[0].to_status, "nouvelle");
console.log("historique : création journalisée (Client / site) : OK");

// Changement par un admin : e-mail lu dans le jeton de session
await db.exec(`begin; select set_config('request.jwt.claims', '{"email":"gerant@mobile-empire.test","sub":"00000000-0000-0000-0000-000000000001"}', true);
  update public.orders set status = 'confirmee' where id = '${id1}'; commit;`);
await db.exec(`update public.orders set status = 'confirmee' where id = '${id1}'`); // même statut : rien à journaliser
h = await hist(id1);
assert.equal(h.length, 2);
assert.deepEqual([h[1].from_status, h[1].to_status, h[1].changed_by_email], ["nouvelle", "confirmee", "gerant@mobile-empire.test"]);
console.log("historique : nouvelle → confirmée par gerant@… ; même statut non journalisé : OK");

// Annulation : remise en stock par le déclencheur existant, et journalisée
const stockBefore = (await db.query("select stock from public.products where id = $1", [watch.id])).rows[0].stock;
await db.exec(`update public.orders set status = 'annulee' where id = '${id1}'`);
const stockAfter = (await db.query("select stock from public.products where id = $1", [watch.id])).rows[0].stock;
assert.equal(stockAfter, stockBefore + 2);
assert.equal((await hist(id1)).at(-1).to_status, "annulee");
console.log(`annulation : stock ${stockBefore} → ${stockAfter} (+2) et journalisée : OK`);

// Rejouer tout le script ne duplique pas l'historique
const before = Number((await db.query("select count(*) as n from public.order_status_history")).rows[0].n);
await load();
const after = Number((await db.query("select count(*) as n from public.order_status_history")).rows[0].n);
assert.equal(after, before);
console.log(`rejouable : historique inchangé (${after} lignes) : OK`);

// Droits déclarés (GRANT)
const priv = async (role, table, p) => (await db.query(`select has_table_privilege('${role}', '${table}', '${p}') as ok`)).rows[0].ok;
for (const t of ["public.orders", "public.order_status_history"]) {
  for (const p of ["select", "insert", "update", "delete"]) assert.equal(await priv("anon", t, p), false, `anon ${p} ${t}`);
}
assert.equal(await priv("authenticated", "public.orders", "insert"), false);
assert.equal(await priv("authenticated", "public.orders", "delete"), false);
assert.equal((await db.query("select has_column_privilege('authenticated', 'public.orders', 'total', 'update') as ok")).rows[0].ok, false);
assert.equal((await db.query("select has_column_privilege('authenticated', 'public.orders', 'status', 'update') as ok")).rows[0].ok, true);
for (const p of ["insert", "update", "delete"]) assert.equal(await priv("authenticated", "public.order_status_history", p), false);
console.log("GRANT : anon n'a aucun droit sur commandes et historique ; authenticated : lecture + statut seul : OK");

// Droits réels : on se met dans la peau des rôles
await assert.rejects(db.exec("set role anon; select * from public.orders;"), /permission denied/);
await db.exec("reset role");
await assert.rejects(db.exec("set role anon; insert into public.orders (customer_name, phone, region, items, subtotal, total) values ('x', '76123456', 'x', '[{}]', 0, 0);"), /permission denied/);
await db.exec("reset role");
await assert.rejects(db.exec("set role anon; select * from public.order_status_history;"), /permission denied/);
await db.exec("reset role");
await db.exec("set role authenticated; select set_config('test.uid', '00000000-0000-0000-0000-0000000000f0', false);");
const visible = Number((await db.query("select count(*) as n from public.orders")).rows[0].n);
await db.exec(`reset role; select set_config('test.uid', '${BASE}', false);`);
assert.equal(visible, 0, "un connecté non admin ne voit aucune commande");
await assert.rejects(db.exec("set role authenticated; insert into public.order_status_history (order_id, to_status) values ('" + id1 + "', 'livree');"), /permission denied/);
await db.exec("reset role");
await assert.rejects(db.exec("set role anon; select public.place_order('{}'::jsonb, '[]'::jsonb, 'home', 'cod');"), /permission denied/);
await db.exec("reset role");
console.log("rôles réels : anon refusé (lecture, écriture, place_order), authenticated non admin ne voit aucune commande : OK");
console.log("TESTS (a) COMMANDES : OK");

// ===================== (b) Demandes de réparation =====================
const repair = async (r) => (await db.query("select * from public.create_repair_request($1::jsonb)", [JSON.stringify(r)])).rows[0];
const r1 = await repair({ name: "Awa Traoré", phone: "76123456", device: "Samsung Galaxy A15", issue: "Écran cassé, tactile ne répond plus" });
assert.match(r1.request_number, /^REP-\d+$/);
const row1 = (await db.query("select * from public.repair_requests where id = $1", [r1.request_id])).rows[0];
assert.equal(row1.status, "nouvelle");
assert.equal(row1.quote_amount, null);
assert.equal(row1.internal_notes, "");
console.log(`demande ${r1.request_number} créée (statut nouvelle) : OK`);

await fail(repair({ name: "A", phone: "76123456", device: "Tecno", issue: "Écran" }), "invalid_name");
await fail(repair({ name: "Awa", phone: "12345678", device: "Tecno", issue: "Écran" }), "invalid_phone");
await fail(repair({ name: "Awa", phone: "7612345", device: "Tecno", issue: "Écran" }), "invalid_phone");
await fail(repair({ name: "Awa", phone: "76123456", device: "T", issue: "Écran" }), "invalid_device");
await fail(repair({ name: "Awa", phone: "76123456", device: "Tecno", issue: "x" }), "invalid_issue");
await fail(repair({ name: "Awa", phone: "76123456", device: "Tecno", issue: "x".repeat(1001) }), "invalid_issue");
console.log("validation : nom, numéro malien (8 chiffres, pas de 1er chiffre 0/1), modèle, panne : OK");

await repair({ name: "Awa Traoré", phone: "76123456", device: "Tecno Spark 20", issue: "Ne charge plus" });
await repair({ name: "Awa Traoré", phone: "76123456", device: "iPhone 11", issue: "Batterie faible" });
await fail(repair({ name: "Awa Traoré", phone: "76123456", device: "iPhone 12", issue: "Écran" }), "too_many_requests");
await repair({ name: "Moussa Keïta", phone: "63515582", device: "Tecno Camon", issue: "Bloqué" }); // autre numéro : accepté
console.log("anti-abus : 4e demande en une heure pour un même numéro refusée, autre numéro accepté : OK");

// Droits déclarés
for (const p of ["select", "insert", "update", "delete"]) assert.equal(await priv("anon", "public.repair_requests", p), false, `anon ${p}`);
assert.equal(await priv("authenticated", "public.repair_requests", "insert"), false);
assert.equal(await priv("authenticated", "public.repair_requests", "delete"), false);
const colPriv = async (c) => (await db.query(`select has_column_privilege('authenticated', 'public.repair_requests', '${c}', 'update') as ok`)).rows[0].ok;
for (const c of ["status", "quote_amount", "internal_notes"]) assert.equal(await colPriv(c), true, `update ${c}`);
for (const c of ["customer_name", "phone", "device", "issue", "number", "created_at"]) assert.equal(await colPriv(c), false, `update ${c} refusé`);
const rgrants = (await db.query("select grantee from information_schema.routine_privileges where routine_name = 'create_repair_request'")).rows.map((r) => r.grantee);
assert.ok(rgrants.includes("service_role") && !rgrants.includes("anon") && !rgrants.includes("authenticated"));
console.log("GRANT : anon aucun droit ; admin : lecture + statut, devis, notes seulement ; création réservée au serveur : OK");

// Droits réels
await assert.rejects(db.exec("set role anon; select * from public.repair_requests;"), /permission denied/);
await db.exec("reset role");
await assert.rejects(db.exec("set role anon; insert into public.repair_requests (customer_name, phone, device, issue) values ('Spam', '76000000', 'X', 'spam');"), /permission denied/);
await db.exec("reset role");
await assert.rejects(db.exec(`set role anon; select public.create_repair_request('{"name":"Spam","phone":"76000000","device":"X1","issue":"spam"}'::jsonb);`), /permission denied/);
await db.exec("reset role");
await db.exec("set role authenticated");
const seen = Number((await db.query("select count(*) as n from public.repair_requests")).rows[0].n);
await db.exec("reset role");
assert.equal(seen, 0, "un connecté non admin ne voit aucune demande");
await assert.rejects(db.exec(`set role authenticated; update public.repair_requests set phone = '70000000' where id = '${r1.request_id}';`), /permission denied/);
await db.exec("reset role");
console.log("rôles réels : anon refusé (lecture, écriture, fonction) ; connecté non admin : rien visible, coordonnées non modifiables : OK");

// Suivi par l'admin (colonnes autorisées), contraintes
await db.exec(`update public.repair_requests set status = 'devis_envoye', quote_amount = 25000, internal_notes = 'Écran à commander' where id = '${r1.request_id}'`);
await assert.rejects(db.exec(`update public.repair_requests set quote_amount = -5 where id = '${r1.request_id}'`), /check/);
await assert.rejects(db.exec(`update public.repair_requests set status = 'inconnu' where id = '${r1.request_id}'`), /invalid input value for enum/);
console.log("suivi : statut + devis + notes enregistrés ; devis négatif et statut inconnu refusés : OK");

const nrep = Number((await db.query("select count(*) as n from public.repair_requests")).rows[0].n);
await load();
assert.equal(Number((await db.query("select count(*) as n from public.repair_requests")).rows[0].n), nrep);
console.log("rejouable : demandes conservées : OK");
console.log("TESTS (b) RÉPARATIONS : OK");

// ===================== (c) Tableau de bord =====================
// Un vrai admin : utilisateur Auth + ligne dans public.admins ; auth.uid() simulé par test.uid
const ADMIN = "00000000-0000-0000-0000-0000000000ad";
const USER = "00000000-0000-0000-0000-0000000000ee";
await db.query("insert into auth.users (id, email) values ($1, 'gerant@test'), ($2, 'client@test')", [ADMIN, USER]);
await db.query("insert into public.admins (user_id) values ($1)", [ADMIN]);
const as = async (role, uid, q) => {
  await db.exec(`set role ${role}; select set_config('test.uid', '${uid}', false);`);
  try { return await db.query(q); } finally { await db.exec(`reset role; select set_config('test.uid', '${BASE}', false);`); }
};

await assert.rejects(as("anon", "", "select public.admin_dashboard_stats()"), /permission denied/);
await assert.rejects(as("authenticated", USER, "select public.admin_dashboard_stats()"), /forbidden/);
console.log("statistiques : visiteur refusé, connecté non admin refusé (forbidden) : OK");

const st = (await as("authenticated", ADMIN, "select public.admin_dashboard_stats() as s")).rows[0].s;
// Commandes du test : CMD-1001 annulée (51 500), puis 35 000, 7 500 (retrait), 26 500 : toutes « nouvelle »
assert.equal(Number(st.today.orders), 3);
assert.equal(Number(st.today.revenue), 69000);
assert.equal(Number(st.month.revenue), 69000);
assert.equal(Number(st.month.cancelled), 1);
assert.equal(Number(st.month.collected), 0);
assert.deepEqual(st.pending, { nouvelle: 3, confirmee: 0, expediee: 0 });
// Réparations : REP-1001 devis envoyé, 3 nouvelles
assert.deepEqual(st.repairs.pending, { nouvelle: 3, devis_envoye: 1, en_cours: 0, prete: 0 });
assert.deepEqual(st.repairs.received, { today: 4, week: 4, month: 4 });
console.log("statistiques admin : 3 commandes / 69 000 FCFA aujourd'hui (annulée exclue), 3 à confirmer ; réparations : 3 nouvelles, 1 devis envoyé, 4 reçues : OK");

// Une commande livrée compte dans « encaissé »
await db.exec(`update public.orders set status = 'livree' where number = '${o3.number}'`);
const st2 = (await as("authenticated", ADMIN, "select public.admin_dashboard_stats() as s")).rows[0].s;
assert.equal(Number(st2.month.collected), 7500);
assert.equal(Number(st2.pending.nouvelle), 2);
console.log("commande livrée : 7 500 FCFA encaissés, plus que 2 à confirmer : OK");

// L'admin voit tout, mais ne modifie que les colonnes prévues
assert.equal(Number((await as("authenticated", ADMIN, "select count(*) as n from public.orders")).rows[0].n), 4);
assert.equal(Number((await as("authenticated", ADMIN, "select count(*) as n from public.repair_requests")).rows[0].n), 4);
assert.equal(Number((await as("authenticated", ADMIN, "select count(*) as n from public.order_status_history")).rows[0].n) > 0, true);
await as("authenticated", ADMIN, `update public.repair_requests set status = 'en_cours', internal_notes = 'Pièce reçue' where id = '${r1.request_id}'`);
await assert.rejects(as("authenticated", ADMIN, `update public.repair_requests set phone = '70000000' where id = '${r1.request_id}'`), /permission denied/);
await assert.rejects(as("authenticated", ADMIN, `update public.orders set total = 1 where number = '${o2.number}'`), /permission denied/);
await assert.rejects(as("authenticated", ADMIN, `delete from public.orders where number = '${o2.number}'`), /permission denied/);
console.log("admin : voit commandes, demandes et historique ; suivi modifiable ; téléphone, montant et suppression refusés : OK");
console.log("TESTS (c) TABLEAU DE BORD : OK");

// ===================== Étape 1 : produits (promo datée, prix à renseigner) =====================
const loupe = (await db.query("select id, price, stock from public.products where slug = 'loupe-ecran'")).rows[0];
const priceOf = async (id) => Number((await order([{ product_id: id, qty: 1 }], "pickup")).subtotal);

await db.exec(`update public.products set promo_price = 5000 where id = '${loupe.id}'`);
assert.equal(await priceOf(loupe.id), 5000);
await db.exec(`update public.products set promo_starts_at = now() + interval '2 days' where id = '${loupe.id}'`);
assert.equal(await priceOf(loupe.id), 7000);
await db.exec(`update public.products set promo_starts_at = now() - interval '3 days', promo_ends_at = now() - interval '1 day' where id = '${loupe.id}'`);
assert.equal(await priceOf(loupe.id), 7000);
await db.exec(`update public.products set promo_ends_at = now() + interval '1 day' where id = '${loupe.id}'`);
assert.equal(await priceOf(loupe.id), 5000);
console.log("promo : appliquée en cours (5 000), ignorée si programmée ou terminée (7 000) : OK");

await assert.rejects(db.exec(`update public.products set promo_price = 9000 where id = '${loupe.id}'`), /products_promo_price_check/);
await assert.rejects(db.exec(`update public.products set promo_starts_at = now(), promo_ends_at = now() - interval '1 day' where id = '${loupe.id}'`), /products_promo_dates_check/);
console.log("contraintes : prix promo ≥ prix refusé, fin avant début refusée : OK");

await db.exec(`update public.products set price = 0, promo_price = null, promo_starts_at = null, promo_ends_at = null where id = '${loupe.id}'`);
await fail(order([{ product_id: loupe.id, qty: 1 }], "pickup"), "product_unavailable");
console.log("prix à renseigner (0 FCFA) : commande refusée : OK");

// Conversion des anciens prix barrés
const legacy = (await db.query(`insert into public.products (name, slug, price, old_price, stock, images) values ('Ancien', 'ancien-promo', 8000, 10000, 3, '{/photos/x.webp}') returning id`)).rows[0].id;
await load();
const conv = (await db.query("select price, old_price, promo_price from public.products where id = $1", [legacy])).rows[0];
assert.deepEqual([Number(conv.price), conv.old_price, Number(conv.promo_price)], [10000, null, 8000]);
await load();
const conv2 = (await db.query("select price, promo_price from public.products where id = $1", [legacy])).rows[0];
assert.deepEqual([Number(conv2.price), Number(conv2.promo_price)], [10000, 8000]);
console.log("ancien prix barré 10 000 → 8 000 converti en promo, stable au 2e passage : OK");

// L'admin peut gérer les nouveaux champs (GRANT de la table produits)
await as("authenticated", ADMIN, `update public.products set promo_price = 6000, promo_ends_at = now() + interval '7 days', price = 9000 where id = '${legacy}'`);
await assert.rejects(as("authenticated", USER, `update public.products set price = 1 where id = '${legacy}'`).then((r) => { if (r.affectedRows === 0) throw new Error("aucune ligne (RLS)"); }), /aucune ligne|permission/);
console.log("admin : promo modifiable ; non-admin : aucune ligne modifiable (RLS) : OK");
console.log("TESTS ÉTAPE 1 PRODUITS : OK");

// ===================== Étape 2 : catégories (masquage, suppression protégée) =====================
const gad = (await db.query("select c.id as cat, p.id as prod from public.categories c join public.products p on p.category_id = c.id where p.slug = 'mini-batterie-porte-cles'")).rows[0];
const visibleProducts = async (role) => Number((await as(role, role === "anon" ? "" : USER, `select count(*) as n from public.products where id = '${gad.prod}'`)).rows[0].n);
const visibleCat = async (role, uid) => Number((await as(role, uid, `select count(*) as n from public.categories where id = '${gad.cat}'`)).rows[0].n);
assert.equal(await visibleProducts("anon"), 1);
await assert.rejects(as("authenticated", USER, `update public.categories set is_active = false where id = '${gad.cat}'`).then((r) => { if (r.affectedRows === 0) throw new Error("aucune ligne (RLS)"); }), /aucune ligne|permission/);
await as("authenticated", ADMIN, `update public.categories set is_active = false where id = '${gad.cat}'`);
assert.equal(await visibleCat("anon", ""), 0);
assert.equal(await visibleProducts("anon"), 0);
assert.equal(await visibleCat("authenticated", ADMIN), 1);
assert.equal(Number((await as("authenticated", ADMIN, `select count(*) as n from public.products where id = '${gad.prod}'`)).rows[0].n), 1);
await fail(order([{ product_id: gad.prod, qty: 1, storage: "" }], "pickup"), "product_unavailable");
console.log("catégorie masquée : invisible du public avec ses produits, visible de l'admin, commande refusée ; non-admin ne peut pas masquer : OK");
await as("authenticated", ADMIN, `update public.categories set is_active = true where id = '${gad.cat}'`);
assert.equal(await visibleProducts("anon"), 1);

await assert.rejects(as("authenticated", ADMIN, `delete from public.categories where id = '${gad.cat}'`), /foreign key|violates/);
const empty = (await as("authenticated", ADMIN, `insert into public.categories (name, slug, position) values ('Vide', 'vide-test', 99) returning id`)).rows[0].id;
await as("authenticated", ADMIN, `delete from public.categories where id = '${empty}'`);
assert.equal(Number((await db.query("select count(*) as n from public.categories where slug = 'vide-test'")).rows[0].n), 0);
await load();
assert.equal((await db.query("select is_active from public.categories where id = $1", [gad.cat])).rows[0].is_active, true);
console.log("suppression : catégorie avec produits refusée en base, catégorie vide supprimée ; migration rejouable : OK");
console.log("TESTS ÉTAPE 2 CATÉGORIES : OK");

// ===================== Étape 3 : promotions et codes promo =====================
{
  const montre = (await db.query("select p.id, p.price, p.category_id from public.products p where slug = 'montre-connectee-yesido-io22'")).rows[0];
  const basePrice = Number(montre.price); // 25 000
  await db.exec("update public.products set stock = 50 where slug = 'montre-connectee-yesido-io22'");
  const unit = async () => Number((await order([{ product_id: montre.id, qty: 1, color: "", storage: "" }], "pickup")).subtotal);

  // Promotion produit −10 % : 22 500 ; catégorie −3 000 FCFA : 22 000 (meilleur prix) ; tout le site −50 % programmée : ignorée
  const p1 = (await as("authenticated", ADMIN, `insert into public.promotions (name, kind, value, scope, product_id) values ('Montre -10', 'percent', 10, 'product', '${montre.id}') returning id`)).rows[0].id;
  assert.equal(await unit(), Math.round((basePrice * 0.9) / 5) * 5);
  await as("authenticated", ADMIN, `insert into public.promotions (name, kind, value, scope, category_id) values ('Montres -3000', 'amount', 3000, 'category', '${montre.category_id}')`);
  assert.equal(await unit(), basePrice - 3000);
  await as("authenticated", ADMIN, `insert into public.promotions (name, kind, value, scope, starts_at) values ('Soldes', 'percent', 50, 'all', now() + interval '1 day')`);
  assert.equal(await unit(), basePrice - 3000);
  console.log("promotions : produit −10 %, catégorie −3 000 (meilleur prix retenu), programmée ignorée : OK");

  // Une promo terminée ou désactivée ne compte plus ; contraintes
  await db.exec("update public.promotions set is_active = false where name = 'Montres -3000'");
  assert.equal(await unit(), Math.round((basePrice * 0.9) / 5) * 5);
  await db.exec(`update public.promotions set ends_at = now() - interval '1 hour', starts_at = now() - interval '2 days' where id = '${p1}'`);
  assert.equal(await unit(), basePrice);
  await assert.rejects(db.exec("insert into public.promotions (name, kind, value, scope) values ('Trop', 'percent', 95, 'all')"), /promotions_percent_check/);
  await assert.rejects(db.exec("insert into public.promotions (name, kind, value, scope) values ('Sans cible', 'percent', 10, 'product')"), /promotions_target_check/);
  // Remise plus grande que le prix : ignorée (jamais de prix nul)
  await db.exec(`insert into public.promotions (name, kind, value, scope, product_id) values ('Énorme', 'amount', 999999, 'product', '${montre.id}')`);
  assert.equal(await unit(), basePrice);
  await db.exec("delete from public.promotions");
  console.log("promotions : terminée / désactivée ignorée, % > 90 refusé, cible obligatoire, remise ≥ prix ignorée : OK");

  // Lecture publique : promotions actives seulement ; codes promo jamais lisibles
  await db.exec("insert into public.promotions (name, kind, value, scope, is_active) values ('Visible', 'percent', 5, 'all', true), ('Cachée', 'percent', 5, 'all', false)");
  assert.deepEqual((await as("anon", "", "select name from public.promotions order by name")).rows.map((r) => r.name), ["Visible"]);
  await assert.rejects(as("anon", "", "insert into public.promotions (name, kind, value, scope) values ('Pirate', 'percent', 50, 'all')"), /permission denied|row-level/);
  await assert.rejects(as("authenticated", USER, "insert into public.promotions (name, kind, value, scope) values ('Pirate', 'percent', 50, 'all')"), /row-level|permission/);
  await db.exec("delete from public.promotions");

  await db.exec("insert into public.promo_codes (code, kind, value, min_order, max_uses) values ('BIENVENUE10', 'percent', 10, 20000, 2), ('MOINS2000', 'amount', 2000, 0, null)");
  await assert.rejects(as("anon", "", "select * from public.promo_codes"), /permission denied/);
  assert.equal((await as("authenticated", USER, "select * from public.promo_codes")).rows.length, 0);
  await assert.rejects(as("anon", "", "select public.check_promo_code('BIENVENUE10')"), /permission denied/);
  console.log("sécurité : promotions actives lisibles, écriture admin seule ; codes et vérification invisibles du public : OK");

  // Codes promo dans place_order
  const withCode = (code, qty = 1) => {
    const customer = { name: "Client Test", phone: "76123456", zone_id: "bamako-commune-1", city: "Bamako", address: "Rue test, porte 12", promo_code: code };
    return db
      .query("select * from public.place_order($1::jsonb, $2::jsonb, 'pickup', 'cod')", [JSON.stringify(customer), JSON.stringify([{ product_id: montre.id, qty, color: "", storage: "" }])])
      .then(async (r) => (await db.query("select number, subtotal, discount, total, promo_code, status from public.orders where id = $1", [r.rows[0].order_id])).rows[0]);
  };
  const c1 = await withCode(" bienvenue10 ");
  assert.deepEqual([Number(c1.subtotal), Number(c1.discount), Number(c1.total), c1.promo_code], [basePrice, basePrice * 0.1, basePrice * 0.9, "BIENVENUE10"]);
  const c2 = await withCode("MOINS2000");
  assert.deepEqual([Number(c2.discount), Number(c2.total)], [2000, basePrice - 2000]);
  console.log(`code BIENVENUE10 : −10 % (${c1.total}), MOINS2000 : −2 000 : OK`);

  await fail(withCode("INCONNU"), "promo_code_invalid");
  await fail(
    db.query("select * from public.place_order($1::jsonb, $2::jsonb, 'pickup', 'cod')", [
      JSON.stringify({ name: "Client Test", phone: "76123456", city: "", address: "", promo_code: "BIENVENUE10" }),
      JSON.stringify([{ product_id: (await db.query("select id from public.products where slug like 'station%'")).rows[0].id, qty: 1 }]),
    ]),
    "promo_code_min_order",
  );
  await withCode("BIENVENUE10"); // 2e utilisation
  await fail(withCode("BIENVENUE10"), "promo_code_used_up");
  assert.equal((await db.query("select public.check_promo_code('bienvenue10') as r")).rows[0].r.reason, "used_up");
  // Annuler une commande rend l'utilisation
  await db.exec(`update public.orders set status = 'annulee' where number = '${c1.number}'`);
  assert.equal((await db.query("select public.check_promo_code('BIENVENUE10') as r")).rows[0].r.ok, true);
  await withCode("BIENVENUE10");
  await db.exec("update public.promo_codes set expires_at = now() - interval '1 minute' where code = 'MOINS2000'");
  await fail(withCode("MOINS2000"), "promo_code_expired");
  await db.exec("update public.promo_codes set is_active = false where code = 'BIENVENUE10'");
  await fail(withCode("BIENVENUE10"), "promo_code_invalid");
  console.log("codes : inconnu, minimum non atteint, épuisé, expiré, désactivé refusés ; annulation = utilisation rendue : OK");

  // Sans code : discount 0, total inchangé
  const plain = await order([{ product_id: montre.id, qty: 1, color: "", storage: "" }], "pickup");
  assert.equal(Number(plain.total), basePrice);
  await load();
  console.log("migration rejouable avec promotions et codes : OK");
  console.log("TESTS ÉTAPE 3 PROMOTIONS : OK");
}

// ===================== Étape 4 : stock (seuil, historique) =====================
{
  assert.equal((await db.query("select value from public.settings where key = 'stock'")).rows[0].value.low_threshold, 3);
  const st = (await db.query("select id, stock, name from public.products where slug like 'station%'")).rows[0];
  const last = async () => (await db.query("select delta, stock_after, reason, note, actor from public.stock_movements where product_id = $1 order by id desc limit 1", [st.id])).rows[0];

  // Ajustement par l'admin, avec motif (fonction admin_set_stock)
  const adminClaims = JSON.stringify({ role: "authenticated", email: "admin@test.ml", sub: ADMIN });
  const asAdminClaims = async (q) => {
    await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false); select set_config('request.jwt.claims', '${adminClaims}', false);`);
    try { return await db.query(q); } finally { await db.exec(`reset role; select set_config('test.uid', '${BASE}', false); select set_config('request.jwt.claims', '', false);`); }
  };
  await asAdminClaims(`select public.admin_set_stock('${st.id}', ${st.stock + 4}, 'Arrivage du lundi')`);
  let m = await last();
  assert.deepEqual([m.delta, m.stock_after, m.reason, m.note, m.actor], [4, st.stock + 4, "ajustement", "Arrivage du lundi", "admin@test.ml"]);
  // Modification directe (liste des produits) : ajustement sans motif
  await asAdminClaims(`update public.products set stock = stock - 1 where id = '${st.id}'`);
  m = await last();
  assert.deepEqual([m.delta, m.reason, m.note], [-1, "ajustement", null]);
  console.log("ajustement admin : motif et e-mail enregistrés ; modification directe sans motif : OK");

  // Non-admin : refusé ; historique illisible pour le public et les non-admins ; jamais modifiable
  await assert.rejects(as("authenticated", USER, `select public.admin_set_stock('${st.id}', 99, 'pirate')`), /forbidden/);
  await assert.rejects(as("anon", "", `select public.admin_set_stock('${st.id}', 99, 'pirate')`), /permission denied/);
  await assert.rejects(as("anon", "", "select * from public.stock_movements"), /permission denied/);
  assert.equal((await as("authenticated", USER, "select * from public.stock_movements")).rows.length, 0);
  assert.ok((await as("authenticated", ADMIN, "select * from public.stock_movements")).rows.length > 0);
  await assert.rejects(as("authenticated", ADMIN, "delete from public.stock_movements"), /permission denied/);
  await assert.rejects(as("authenticated", ADMIN, "insert into public.stock_movements (product_name, delta, stock_after, reason) values ('x', 1, 1, 'ajustement')"), /permission denied/);
  await assert.rejects(asAdminClaims(`select public.admin_set_stock('${st.id}', -2, null)`), /invalid_stock/);
  console.log("sécurité : non-admin refusé, historique lisible par l'admin seul, jamais modifiable, stock négatif refusé : OK");

  // Vente (requête clé de service) puis annulation et réactivation de la commande
  const before = (await db.query("select stock from public.products where id = $1", [st.id])).rows[0].stock;
  await db.exec(`select set_config('request.jwt.claims', '{"role":"service_role"}', false)`);
  const sale = await order([{ product_id: st.id, qty: 2, color: "", storage: "" }], "pickup");
  await db.exec("select set_config('request.jwt.claims', '', false)");
  m = await last();
  assert.deepEqual([m.delta, m.stock_after, m.reason, m.actor], [-2, before - 2, "vente", "Commande en ligne"]);
  await asAdminClaims(`update public.orders set status = 'annulee' where number = '${sale.number}'`);
  m = await last();
  assert.deepEqual([m.delta, m.reason, m.actor], [2, "annulation", "admin@test.ml"]);
  await asAdminClaims(`update public.orders set status = 'confirmee' where number = '${sale.number}'`);
  m = await last();
  assert.deepEqual([m.delta, m.reason], [-2, "reprise"]);
  console.log("vente −2 (Commande en ligne), annulation +2 et réactivation −2 (e-mail de l'admin) : OK");

  // Création d'un produit avec du stock
  const np = (await db.query("insert into public.products (name, slug, price, stock, images) values ('Neuf', 'neuf-stock', 1000, 7, '{/photos/x.webp}') returning id")).rows[0].id;
  const c = (await db.query("select delta, reason from public.stock_movements where product_id = $1", [np])).rows[0];
  assert.deepEqual([c.delta, c.reason], [7, "creation"]);
  await db.exec(`delete from public.products where id = '${np}'`);
  assert.equal((await db.query("select product_id from public.stock_movements where product_name = 'Neuf'")).rows[0].product_id, null);
  await load();
  assert.equal((await db.query("select value from public.settings where key = 'stock'")).rows[0].value.low_threshold, 3);
  console.log("création +7 ; produit supprimé : l'historique reste ; migration rejouable : OK");
  console.log("TESTS ÉTAPE 4 STOCK : OK");
}

// ===================== Étape 5 : clients =====================
{
  await db.exec("delete from public.repair_requests");
  await db.exec(`insert into public.repair_requests (customer_name, phone, device, issue, created_at) values ('Awa Traoré', '66554433', 'Tecno Spark 20', 'Écran cassé', now() - interval '1 hour'), ('Client Test (répar.)', '76123456', 'iPhone 11', 'Batterie', now())`);
  const rows = (await as("authenticated", ADMIN, "select * from public.admin_customers(null, 'recent', 50)")).rows;
  const test = rows.find((r) => r.phone === "76123456");
  const expected = (await db.query("select count(*) filter (where status <> 'annulee') as n, coalesce(sum(total) filter (where status <> 'annulee'), 0) as t from public.orders where phone = '76123456'")).rows[0];
  assert.equal(Number(test.orders_count), Number(expected.n));
  assert.equal(Number(test.total_spent), Number(expected.t));
  assert.equal(Number(test.repairs_count), 1);
  assert.equal(test.name, "Client Test (répar.)"); // nom le plus récent
  const awa = rows.find((r) => r.phone === "66554433");
  assert.deepEqual([Number(awa.orders_count), Number(awa.total_spent), Number(awa.repairs_count)], [0, 0, 1]);
  assert.equal(rows[0].phone, "76123456"); // tri par dernière activité
  console.log(`clients : ${rows.length} ; Client Test ${test.orders_count} commandes, ${test.total_spent} FCFA hors annulées, 1 réparation : OK`);

  const byPhone = (await as("authenticated", ADMIN, "select phone from public.admin_customers('+223 66 55', 'recent', 50)")).rows;
  assert.deepEqual(byPhone.map((r) => r.phone), ["66554433"]);
  const byName = (await as("authenticated", ADMIN, "select phone from public.admin_customers('awa', 'recent', 50)")).rows;
  assert.deepEqual(byName.map((r) => r.phone), ["66554433"]);
  const bySpent = (await as("authenticated", ADMIN, "select phone from public.admin_customers(null, 'depenses', 50)")).rows;
  assert.equal(bySpent[0].phone, "76123456");
  console.log("recherche par téléphone (+223 66 55) et par nom, tri par dépenses : OK");

  await assert.rejects(as("authenticated", USER, "select * from public.admin_customers()"), /forbidden/);
  await assert.rejects(as("anon", "", "select * from public.admin_customers()"), /permission denied/);
  await load();
  console.log("sécurité : non-admin refusé, visiteur refusé ; migration rejouable : OK");
  console.log("TESTS ÉTAPE 5 CLIENTS : OK");
}

// ===================== Étape 6 : rôles d'équipe =====================
{
  // L'admin des tests (inséré sans rôle) est devenu propriétaire
  assert.equal((await db.query("select role from public.admins where user_id = $1", [ADMIN])).rows[0].role, "owner");
  const SELLER = "00000000-0000-0000-0000-00000000005e";
  const MANAGER = "00000000-0000-0000-0000-00000000004a";
  await db.query("insert into auth.users (id, email) values ($1, 'vendeur@test'), ($2, 'Gerant2@Test')", [SELLER, MANAGER]);

  // Le propriétaire ajoute un vendeur et un gérant (e-mail insensible à la casse)
  await as("authenticated", ADMIN, "select public.owner_add_member('vendeur@test', 'seller')");
  await as("authenticated", ADMIN, "select public.owner_add_member('gerant2@test', 'manager')");
  await assert.rejects(as("authenticated", ADMIN, "select public.owner_add_member('inconnu@test', 'seller')"), /user_not_found/);
  await assert.rejects(as("authenticated", ADMIN, "select public.owner_add_member('vendeur@test', 'owner')"), /invalid_role/);
  const team = (await as("authenticated", ADMIN, "select email, role, is_me from public.owner_team()")).rows;
  assert.deepEqual(team.map((t) => [t.email, t.role]), [["gerant@test", "owner"], ["Gerant2@Test", "manager"], ["vendeur@test", "seller"]]);
  assert.equal(team[0].is_me, true);
  console.log("équipe : propriétaire, gérant et vendeur ajoutés ; e-mail inconnu et rôle « owner » refusés : OK");

  // Seul le propriétaire gère l'équipe ; jamais un propriétaire
  await assert.rejects(as("authenticated", MANAGER, "select * from public.owner_team()"), /forbidden/);
  await assert.rejects(as("authenticated", MANAGER, `select public.owner_set_role('${SELLER}', 'manager')`), /forbidden/);
  await assert.rejects(as("authenticated", SELLER, `select public.owner_add_member('client@test', 'manager')`), /forbidden/);
  await assert.rejects(as("authenticated", ADMIN, `select public.owner_set_role('${ADMIN}', 'seller')`), /not_found/);
  await assert.rejects(as("authenticated", ADMIN, `select public.owner_remove_member('${ADMIN}')`), /not_found/);
  await assert.rejects(as("anon", "", "select * from public.owner_team()"), /permission denied/);
  await assert.rejects(as("authenticated", SELLER, "insert into public.admins (user_id, role) values ('" + USER + "', 'owner')"), /permission denied|row-level/);
  console.log("gestion d'équipe : gérant, vendeur et visiteur refusés ; un propriétaire ne se modifie pas : OK");

  // Droits du vendeur : commandes, réparations, stock ; rien d'autre
  const ord = (await db.query("select id, status from public.orders where status <> 'annulee' order by created_at desc limit 1")).rows[0];
  assert.ok((await as("authenticated", SELLER, "select count(*) as n from public.orders")).rows[0].n > 0);
  const upd = await as("authenticated", SELLER, `update public.orders set status = 'confirmee' where id = '${ord.id}'`);
  assert.equal(upd.affectedRows, 1);
  await assert.rejects(as("authenticated", SELLER, `update public.orders set total = 1 where id = '${ord.id}'`), /permission denied/);
  assert.ok((await as("authenticated", SELLER, "select count(*) as n from public.repair_requests")).rows[0].n > 0);
  assert.ok((await as("authenticated", SELLER, "select count(*) as n from public.stock_movements")).rows[0].n > 0);
  const hidden = (await as("authenticated", SELLER, "select count(*) as n from public.products where not is_active")).rows[0].n;
  assert.equal(Number(hidden), Number((await db.query("select count(*) as n from public.products where not is_active")).rows[0].n));
  const st = (await db.query("select id, stock from public.products where slug like 'station%'")).rows[0];
  await as("authenticated", SELLER, `select public.admin_set_stock('${st.id}', ${st.stock + 1}, 'Vendeur')`);
  assert.equal((await db.query("select stock from public.products where id = $1", [st.id])).rows[0].stock, st.stock + 1);
  console.log("vendeur : lit et fait avancer les commandes (jamais les montants), lit réparations et historique, ajuste le stock : OK");

  const denied = async (q) => {
    const r = await as("authenticated", SELLER, q).catch((e) => e);
    assert.ok(r instanceof Error || r.affectedRows === 0, `doit être refusé : ${q}`);
  };
  await denied(`update public.products set price = 1 where id = '${st.id}'`);
  await denied(`update public.products set stock = 999 where id = '${st.id}'`);
  await denied("update public.settings set value = '{}'::jsonb where key = 'store'");
  await denied("insert into public.promotions (name, kind, value, scope) values ('x', 'percent', 50, 'all')");
  await denied("select * from public.promo_codes");
  await assert.rejects(as("authenticated", SELLER, "select public.admin_dashboard_stats()"), /forbidden/);
  await assert.rejects(as("authenticated", SELLER, "select * from public.admin_customers()"), /forbidden/);
  assert.equal((await as("authenticated", SELLER, "select public.staff_role() as r")).rows[0].r, "seller");
  assert.equal((await as("authenticated", SELLER, "select public.is_admin() as r")).rows[0].r, false);
  console.log("vendeur : prix, stock direct, réglages, promotions, codes, statistiques et clients refusés : OK");

  // Le gérant fait tout sauf l'équipe ; changement de rôle et retrait
  await as("authenticated", MANAGER, "select public.admin_dashboard_stats()");
  assert.equal((await as("authenticated", MANAGER, `update public.products set price = price where id = '${st.id}'`)).affectedRows, 1);
  await as("authenticated", ADMIN, `select public.owner_set_role('${SELLER}', 'manager')`);
  assert.equal((await as("authenticated", SELLER, "select public.is_admin() as r")).rows[0].r, true);
  await as("authenticated", ADMIN, `select public.owner_remove_member('${SELLER}')`);
  assert.equal((await as("authenticated", SELLER, "select public.is_staff() as r")).rows[0].r, false);
  await load();
  assert.equal((await db.query("select role from public.admins where user_id = $1", [MANAGER])).rows[0].role, "manager");
  console.log("gérant : accès complet hors équipe ; rôle changé puis retiré ; migration rejouable : OK");
  console.log("TESTS ÉTAPE 6 ÉQUIPE : OK");
}

// ===================== Étape 7 : journal d'activité =====================
{
  const claims = (uid, email) => JSON.stringify({ role: "authenticated", email, sub: uid });
  const asWith = async (uid, email, q) => {
    await db.exec(`set role authenticated; select set_config('test.uid', '${uid}', false); select set_config('request.jwt.claims', '${claims(uid, email)}', false);`);
    try { return await db.query(q); } finally { await db.exec(`reset role; select set_config('test.uid', '${BASE}', false); select set_config('request.jwt.claims', '', false);`); }
  };
  await db.exec("delete from public.activity_log");
  const st = (await db.query("select id, price, stock, name from public.products where slug like 'station%'")).rows[0];
  await asWith(ADMIN, "gerant@test", `update public.products set price = ${Number(st.price) + 500}, images = '{/photos/y.webp}' where id = '${st.id}'`);
  let log = (await db.query("select * from public.activity_log order by id desc limit 1")).rows[0];
  assert.deepEqual([log.actor_email, log.action, log.entity, log.label], ["gerant@test", "modification", "produit", st.name]);
  assert.deepEqual(log.changes.price.map(Number), [Number(st.price), Number(st.price) + 500]);
  assert.deepEqual(log.changes.images, ["…", "…"]);
  assert.equal(log.changes.updated_at, undefined);
  console.log("modification d'un produit : auteur, prix avant → après, photos « modifiées » : OK");

  // Ordre d'affichage seul : rien ; vente (clé de service) : rien ; SQL Editor : rien
  const n0 = Number((await db.query("select count(*) as n from public.activity_log")).rows[0].n);
  const cat = (await db.query("select id from public.categories limit 1")).rows[0].id;
  await asWith(ADMIN, "gerant@test", `update public.categories set position = position + 1 where id = '${cat}'`);
  await db.exec(`select set_config('request.jwt.claims', '{"role":"service_role"}', false)`);
  await order([{ product_id: st.id, qty: 1, color: "", storage: "" }], "pickup");
  await db.exec("select set_config('request.jwt.claims', '', false)");
  await db.exec(`update public.products set stock = stock + 1 where id = '${st.id}'`);
  assert.equal(Number((await db.query("select count(*) as n from public.activity_log")).rows[0].n), n0);
  console.log("non journalisé : ordre d'affichage, vente du site, SQL Editor : OK");

  // Ajout, statut de commande, suppression, équipe
  await asWith(ADMIN, "gerant@test", "insert into public.promo_codes (code, kind, value) values ('JOURNAL5', 'percent', 5)");
  await asWith(ADMIN, "gerant@test", "delete from public.promo_codes where code = 'JOURNAL5'");
  const ord = (await db.query("select id, number from public.orders where status = 'confirmee' limit 1")).rows[0];
  await asWith(ADMIN, "gerant@test", `update public.orders set status = 'expediee' where id = '${ord.id}'`);
  const rows = (await db.query("select action, entity, label, changes from public.activity_log order by id desc limit 3")).rows;
  assert.deepEqual(rows.map((r) => [r.action, r.entity, r.label]), [["modification", "commande", ord.number], ["suppression", "code promo", "JOURNAL5"], ["ajout", "code promo", "JOURNAL5"]]);
  assert.deepEqual(rows[0].changes.status, ["confirmee", "expediee"]);
  console.log("ajout et suppression d'un code, statut de commande : OK");

  // Lecture : propriétaire seul ; jamais modifiable
  const MANAGER = "00000000-0000-0000-0000-00000000004a";
  assert.ok((await as("authenticated", ADMIN, "select count(*) as n from public.activity_log")).rows[0].n > 0);
  assert.equal(Number((await as("authenticated", MANAGER, "select count(*) as n from public.activity_log")).rows[0].n), 0);
  await assert.rejects(as("anon", "", "select * from public.activity_log"), /permission denied/);
  await assert.rejects(as("authenticated", ADMIN, "delete from public.activity_log"), /permission denied/);
  await load();
  console.log("journal : lisible par le propriétaire seul, jamais modifiable ; migration rejouable : OK");
  console.log("TESTS ÉTAPE 7 JOURNAL : OK");
}

// ===================== Codes promo : limite d'essais =====================
{
  await db.exec("delete from public.promo_code_attempts; delete from public.promo_codes where code = 'LIMITE10'");
  await db.exec("insert into public.promo_codes (code, kind, value) values ('LIMITE10', 'percent', 10)");
  const A = "a".repeat(64), B = "b".repeat(64);
  const check = async (code, client) => (await db.query("select public.check_promo_code($1, $2) as r", [code, client])).rows[0].r;

  for (let i = 0; i < 5; i++) assert.equal((await check("LIMITE10", A)).ok, true); // les bons codes ne comptent pas
  for (let i = 0; i < 10; i++) assert.equal((await check(`FAUX${i}`, A)).reason, "invalid");
  assert.equal((await check("FAUX99", A)).reason, "too_many_attempts");
  assert.equal((await check("LIMITE10", A)).reason, "too_many_attempts"); // bloqué, même avec le bon code
  assert.equal((await check("LIMITE10", B)).ok, true); // un autre visiteur n'est pas touché
  assert.equal(Number((await db.query("select count(*) as n from public.promo_code_attempts where client = $1", [A])).rows[0].n), 10);
  console.log("limite : 10 essais ratés par heure, bons codes non comptés, autre visiteur libre : OK");

  await db.exec(`update public.promo_code_attempts set created_at = now() - interval '61 minutes' where client = '${A}'`);
  assert.equal((await check("LIMITE10", A)).ok, true);
  await db.exec(`update public.promo_code_attempts set created_at = now() - interval '2 days' where client = '${A}'`);
  await check("FAUX", B);
  assert.equal(Number((await db.query("select count(*) as n from public.promo_code_attempts where client = $1", [A])).rows[0].n), 0);
  console.log("après une heure : de nouveau permis ; lignes de plus d'un jour effacées : OK");

  await assert.rejects(as("anon", "", "select * from public.promo_code_attempts"), /permission denied/);
  await assert.rejects(as("authenticated", ADMIN, "select * from public.promo_code_attempts"), /permission denied/);
  await assert.rejects(as("anon", "", "select public.check_promo_code('LIMITE10', 'x')"), /permission denied/);
  assert.equal((await db.query("select public.check_promo_code('LIMITE10') as r")).rows[0].r.ok, true); // sans client : pas de limite
  await load();
  console.log("table et fonction invisibles du public et de l'admin ; migration rejouable : OK");
  console.log("TESTS LIMITE CODES PROMO : OK");
}

// ===================== Comptes clients =====================
{
  const AMINATA = "00000000-0000-0000-0000-0000000000a1";
  const MOUSSA = "00000000-0000-0000-0000-0000000000b2";
  const NOUVEAU = "00000000-0000-0000-0000-0000000000d3";
  // Inscription e-mail (métadonnées nom, téléphone, CGV) et Google (nom seulement)
  await db.query(
    "insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data) values ($1, 'aminata@exemple.ml', now(), $2, '{\"provider\":\"email\"}')",
    [AMINATA, JSON.stringify({ full_name: "Aminata Coulibaly", phone: "+223 66 11 22 33", cgv_accepted: true })],
  );
  await db.query(
    "insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data) values ($1, 'moussa@gmail.com', now(), $2, '{\"provider\":\"google\"}')",
    [MOUSSA, JSON.stringify({ name: "Moussa Keïta", email_verified: true })],
  );
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'pas.confirme@exemple.ml', '{\"full_name\":\"Pas Confirmé\"}')", [NOUVEAU]);
  const prof = async (id) => (await db.query("select full_name, phone, cgv_accepted_at from public.profiles where id = $1", [id])).rows[0];
  const pa = await prof(AMINATA);
  assert.deepEqual([pa.full_name, pa.phone, pa.cgv_accepted_at !== null], ["Aminata Coulibaly", "66112233", true]);
  const pm = await prof(MOUSSA);
  assert.deepEqual([pm.full_name, pm.phone, pm.cgv_accepted_at], ["Moussa Keïta", null, null]);
  console.log("déclencheur : profil créé pour un compte e-mail (nom, téléphone, CGV) et un compte Google (nom, téléphone à demander) : OK");

  // Commandes : visiteur refusé, compte non confirmé refusé, client confirmé accepté et rattaché
  const watch = (await db.query("select id from public.products where slug = 'montre-connectee-yesido-io22'")).rows[0].id;
  await db.exec("update public.products set stock = 50 where slug = 'montre-connectee-yesido-io22'");
  const customer = JSON.stringify({ name: "Aminata Coulibaly", phone: "66112233", city: "", address: "" });
  const items = JSON.stringify([{ product_id: watch, qty: 1, color: "", storage: "" }]);
  const placeAs = (role, uid) => as(role, uid, `select * from public.place_order('${customer}'::jsonb, '${items}'::jsonb, 'pickup', 'cod')`);
  await assert.rejects(placeAs("anon", ""), /permission denied/);
  await assert.rejects(as("authenticated", "", `select * from public.place_order('${customer}'::jsonb, '${items}'::jsonb, 'pickup', 'cod')`).catch(async (e) => { throw e; }).then(async (r) => r), /not_authenticated/);
  await assert.rejects(placeAs("authenticated", NOUVEAU), /email_not_confirmed/);
  await assert.rejects(placeAs("service_role", ""), /permission denied/);
  const oa = (await placeAs("authenticated", AMINATA)).rows[0];
  const om = (await placeAs("authenticated", MOUSSA)).rows[0];
  assert.equal((await db.query("select user_id from public.orders where id = $1", [oa.order_id])).rows[0].user_id, AMINATA);
  console.log("place_order : visiteur (clé publique) et clé de service refusés, compte non confirmé refusé, client rattaché à sa commande : OK");

  // Prix toujours relus en base (le navigateur n'envoie pas de prix)
  const tricky = JSON.stringify([{ product_id: watch, qty: 1, color: "", storage: "", price: 1 }]);
  const ot = (await as("authenticated", AMINATA, `select * from public.place_order('${customer}'::jsonb, '${tricky}'::jsonb, 'pickup', 'cod')`)).rows[0];
  assert.equal(Number(ot.order_total), Number((await db.query("select price from public.products where id = $1", [watch])).rows[0].price));
  console.log("prix relu en base, prix envoyé ignoré : OK");

  // Lecture : chacun ses commandes ; jamais celles des autres ; aucune modification
  const mine = (await as("authenticated", AMINATA, "select id, user_id from public.orders")).rows;
  assert.ok(mine.length === 2 && mine.every((o) => o.user_id === AMINATA));
  assert.equal((await as("authenticated", MOUSSA, `select count(*) as n from public.orders where id = '${oa.order_id}'`)).rows[0].n, 0);
  assert.equal((await as("authenticated", AMINATA, `update public.orders set status = 'livree' where id = '${oa.order_id}'`)).affectedRows, 0);
  await assert.rejects(as("authenticated", AMINATA, `update public.orders set total = 1 where id = '${oa.order_id}'`), /permission denied/);
  await assert.rejects(as("authenticated", AMINATA, `delete from public.orders where id = '${oa.order_id}'`), /permission denied/);
  await assert.rejects(as("authenticated", AMINATA, "select * from public.order_status_history"), /./).catch(() => {}); // lecture directe : aucune ligne
  assert.equal((await as("authenticated", AMINATA, "select count(*) as n from public.order_status_history")).rows[0].n, 0);
  const hist = (await as("authenticated", AMINATA, `select * from public.my_order_history('${oa.order_id}')`)).rows;
  assert.equal(hist.length, 1);
  assert.equal(hist[0].changed_by_email, undefined);
  assert.equal((await as("authenticated", MOUSSA, `select count(*) as n from public.my_order_history('${oa.order_id}')`)).rows[0].n, 0);
  console.log("RLS : un client ne voit que ses commandes, ne change ni statut ni montant, suit son historique sans e-mail de l'équipe : OK");

  // Réparations : rattachées au compte, notes internes jamais visibles
  const rep = (await db.query("select * from public.create_repair_request($1::jsonb)", [JSON.stringify({ name: "Aminata", phone: "66112233", device: "Tecno Spark", issue: "Écran", user_id: AMINATA })])).rows[0];
  await db.query("update public.repair_requests set internal_notes = 'Client difficile' where id = $1", [rep.request_id]);
  const myRep = (await as("authenticated", AMINATA, "select * from public.my_repairs()")).rows;
  assert.equal(myRep.length, 1);
  assert.equal(myRep[0].internal_notes, undefined);
  assert.equal((await as("authenticated", AMINATA, "select count(*) as n from public.repair_requests")).rows[0].n, 0);
  assert.equal((await as("authenticated", MOUSSA, "select count(*) as n from public.my_repairs()")).rows[0].n, 0);
  const anonRep = (await db.query("select * from public.create_repair_request($1::jsonb)", [JSON.stringify({ name: "Sans compte", phone: "79000011", device: "Itel", issue: "Batterie" })])).rows[0];
  assert.equal((await db.query("select user_id from public.repair_requests where id = $1", [anonRep.request_id])).rows[0].user_id, null);
  console.log("réparations : rattachées au compte connecté, possibles sans compte, notes internes invisibles : OK");

  // Profil : chacun le sien ; ni rôle, ni admins, ni identifiant
  await as("authenticated", AMINATA, "update public.profiles set phone = '66112244', city = 'Bamako', address = 'Rue 10', zone_id = 'bamako-commune-1' where id = auth.uid()");
  assert.equal((await prof(AMINATA)).phone, "66112244");
  assert.equal((await as("authenticated", AMINATA, `update public.profiles set full_name = 'Pirate' where id = '${MOUSSA}'`)).affectedRows, 0);
  assert.equal((await as("authenticated", AMINATA, "select count(*) as n from public.profiles")).rows[0].n, 1);
  await assert.rejects(as("authenticated", AMINATA, `update public.profiles set id = '${MOUSSA}' where id = auth.uid()`), /permission denied/);
  await assert.rejects(as("authenticated", AMINATA, `insert into public.profiles (id) values ('${NOUVEAU}')`), /permission denied/);
  await assert.rejects(as("authenticated", AMINATA, `insert into public.admins (user_id, role) values ('${AMINATA}', 'owner')`), /permission denied/);
  await assert.rejects(as("authenticated", AMINATA, `update public.admins set role = 'owner'`), /permission denied/);
  await assert.rejects(as("authenticated", AMINATA, `select public.owner_add_member('aminata@exemple.ml', 'manager')`), /forbidden/);
  for (const f of ["is_staff", "is_admin", "is_owner"]) assert.equal((await as("authenticated", AMINATA, `select public.${f}() as r`)).rows[0].r, false);
  assert.equal((await as("authenticated", AMINATA, "select public.staff_role() as r")).rows[0].r, null);
  await assert.rejects(as("authenticated", AMINATA, "select public.admin_dashboard_stats()"), /forbidden/);
  await assert.rejects(as("authenticated", AMINATA, "select * from public.admin_customer_accounts()"), /forbidden/);
  assert.equal((await as("authenticated", AMINATA, "select count(*) as n from public.promo_codes")).rows[0].n, 0);
  assert.equal((await as("authenticated", AMINATA, "select count(*) as n from public.stock_movements")).rows[0].n, 0);
  console.log("profil : le sien seulement ; jamais d'accès à admins, aux rôles ni aux écrans de l'équipe : OK");

  // Journaux : une commande de client n'est ni une action d'équipe, ni un ajustement
  assert.equal(Number((await db.query("select count(*) as n from public.activity_log where actor_email = 'aminata@exemple.ml'")).rows[0].n), 0);
  const mv = (await db.query("select reason, actor from public.stock_movements where product_name like 'Montre%' order by id desc limit 1")).rows[0];
  assert.deepEqual([mv.reason, mv.actor], ["vente", "Commande en ligne"]);
  console.log("journaux : commande d'un client = vente, jamais dans le journal de l'équipe : OK");

  // Admin : comptes clients, sans l'équipe
  const accounts = (await as("authenticated", ADMIN, "select * from public.admin_customer_accounts()")).rows;
  const emails = accounts.map((a) => a.email);
  assert.ok(emails.includes("aminata@exemple.ml") && emails.includes("moussa@gmail.com"));
  assert.ok(!emails.includes("gerant@test"));
  const am = accounts.find((a) => a.email === "aminata@exemple.ml");
  assert.deepEqual([Number(am.orders_count), am.provider, am.email_confirmed], [2, "email", true]);
  assert.equal(accounts.find((a) => a.email === "moussa@gmail.com").provider, "google");
  assert.equal((await as("authenticated", ADMIN, "select count(*) as n from public.admin_customer_accounts('66 11 22')")).rows[0].n, 1);
  console.log("admin : comptes clients (sans l'équipe), commandes et total, recherche par téléphone : OK");

  // Limites anti-robots
  const C = "c".repeat(64);
  for (let i = 0; i < 5; i++) {
    assert.equal((await db.query("select public.rate_limit_allowed('signup', $1, 5) as ok", [C])).rows[0].ok, true);
    await db.query("select public.rate_limit_hit('signup', $1)", [C]);
  }
  assert.equal((await db.query("select public.rate_limit_allowed('signup', $1, 5) as ok", [C])).rows[0].ok, false);
  assert.equal((await db.query("select public.rate_limit_allowed('login', $1, 5) as ok", [C])).rows[0].ok, true);
  await assert.rejects(as("anon", "", `select public.rate_limit_hit('login', '${C}')`), /permission denied/);
  await assert.rejects(as("authenticated", AMINATA, "select * from public.rate_limit_hits"), /permission denied/);
  console.log("limites : 5 inscriptions par heure et par visiteur, compteurs séparés, invisibles du public : OK");

  // Suppression du compte : profil effacé, commandes gardées sans lien
  await db.query("delete from auth.users where id = $1", [MOUSSA]);
  assert.equal(await prof(MOUSSA), undefined);
  assert.equal((await db.query("select user_id from public.orders where id = $1", [om.order_id])).rows[0].user_id, null);
  await load();
  assert.equal((await prof(AMINATA)).phone, "66112244");
  console.log("suppression du compte : profil effacé, commandes conservées sans lien ; migration rejouable : OK");
  console.log("TESTS COMPTES CLIENTS : OK");
}

// ===================== Avis produits =====================
{
  const A = "00000000-0000-0000-0000-0000000000a1"; // Aminata (compte client, commandes)
  const Z = "00000000-0000-0000-0000-0000000000e9";
  await db.query("insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, 'zoe@exemple.ml', now(), '{\"full_name\":\"Zoé Traoré\"}')", [Z]);
  const watch = (await db.query("select id from public.products where slug = 'montre-connectee-yesido-io22'")).rows[0].id;
  const loupe = (await db.query("select id from public.products where slug = 'loupe-ecran'")).rows[0].id;
  const insertAs = (uid, product, extra = "") =>
    as("authenticated", uid, `insert into public.product_reviews (product_id, rating, title, body, recommends${extra ? ", photos" : ""}) values ('${product}', 5, '<b>Super</b> montre', 'Très <script>alert(1)</script>bonne montre, je recommande.', true${extra}) returning id`);

  // Visiteur : ni écriture ni lecture d'un avis en attente
  await assert.rejects(as("anon", "", `insert into public.product_reviews (product_id, rating, body) values ('${watch}', 5, 'Avis de visiteur anonyme')`), /permission denied/);
  const ra = (await insertAs(A, watch)).rows[0].id;
  const row = (await db.query("select * from public.product_reviews where id = $1", [ra])).rows[0];
  assert.deepEqual([row.status, row.title, row.body, row.author_name], ["pending", "Super montre", "Très alert(1)bonne montre, je recommande.", "Aminata C."]);
  console.log("avis : connecté seulement, « En attente », HTML retiré, nom affiché « Aminata C. » : OK");

  // Achat vérifié : commande livrée contenant le produit
  assert.equal(row.verified_purchase, false);
  const ord = (await db.query("select id from public.orders where user_id = $1 and items @> $2::jsonb limit 1", [A, JSON.stringify([{ product_id: watch }])])).rows[0].id;
  await db.query("update public.orders set status = 'livree' where id = $1", [ord]);
  await as("authenticated", A, `update public.product_reviews set rating = 4 where id = '${ra}'`);
  assert.equal((await db.query("select verified_purchase from public.product_reviews where id = $1", [ra])).rows[0].verified_purchase, true);
  const rz = (await insertAs(Z, watch)).rows[0].id;
  assert.equal((await db.query("select verified_purchase from public.product_reviews where id = $1", [rz])).rows[0].verified_purchase, false);
  console.log("achat vérifié : oui après une commande livrée ; avis permis sans achat, sans badge : OK");

  // Un seul avis par produit ; jamais valider le sien ; jamais toucher à celui d'un autre
  await assert.rejects(insertAs(A, watch), /duplicate key|unique/);
  await assert.rejects(as("authenticated", A, `update public.product_reviews set status = 'published' where id = '${ra}'`), /permission denied/);
  await assert.rejects(as("authenticated", A, `select public.admin_moderate_product_review('${ra}', 'publish')`), /forbidden/);
  assert.equal((await as("authenticated", A, `update public.product_reviews set rating = 1 where id = '${rz}'`)).affectedRows, 0);
  assert.equal((await as("authenticated", A, `delete from public.product_reviews where id = '${rz}'`)).affectedRows, 0);
  await assert.rejects(as("authenticated", A, `insert into public.product_reviews (product_id, rating, body, user_id) values ('${loupe}', 5, 'Je me fais passer pour un autre', '${Z}')`), /permission denied/);
  console.log("règles : un avis par produit, jamais valider le sien, jamais modifier ni supprimer celui d'un autre : OK");

  // Lecture : publiés + les siens ; en attente et refusés jamais publics
  assert.equal((await as("anon", "", "select count(*) as n from public.product_reviews")).rows[0].n, 0);
  assert.equal((await as("authenticated", Z, "select count(*) as n from public.product_reviews")).rows[0].n, 1); // le sien seulement
  await assert.rejects(as("anon", "", "select user_id from public.product_reviews"), /permission denied/);
  await assert.rejects(as("authenticated", A, "select report_count from public.product_reviews"), /permission denied/);
  await as("authenticated", ADMIN, `select public.admin_moderate_product_review('${ra}', 'publish')`);
  await as("authenticated", ADMIN, `select public.admin_moderate_product_review('${rz}', 'reject', 'Hors sujet')`);
  await assert.rejects(as("authenticated", ADMIN, `select public.admin_moderate_product_review('${rz}', 'reject', '')`), /reason_required/);
  assert.deepEqual((await as("anon", "", "select id from public.product_reviews")).rows.map((r) => r.id), [ra]);
  assert.equal((await as("authenticated", A, `select count(*) as n from public.product_reviews where id = '${rz}'`)).rows[0].n, 0);
  const mine = (await as("authenticated", Z, "select status, reject_reason from public.my_product_reviews()")).rows[0];
  assert.deepEqual([mine.status, mine.reject_reason], ["rejected", "Hors sujet"]);
  console.log("lecture : public = publiés seulement ; refusé visible de son auteur seul, avec le motif : OK");

  // Réponse de la boutique, statistiques, modification → nouvelle relecture
  await as("authenticated", ADMIN, `select public.admin_moderate_product_review('${ra}', 'reply', 'Merci Aminata !')`);
  assert.equal((await as("anon", "", `select reply from public.product_reviews where id = '${ra}'`)).rows[0].reply, "Merci Aminata !");
  const stats = (await as("anon", "", `select * from public.product_rating_stats() where product_id = '${watch}'`)).rows[0];
  assert.deepEqual([stats.reviews, Number(stats.average), stats.recommend_pct], [1, 4, 100]);
  await as("authenticated", A, `update public.product_reviews set body = 'Finalement moyenne, bracelet fragile.', recommends = false where id = '${ra}'`);
  assert.equal((await db.query("select status from public.product_reviews where id = $1", [ra])).rows[0].status, "pending");
  assert.equal((await as("anon", "", "select count(*) as n from public.product_rating_stats()")).rows[0].n, 0);
  await as("authenticated", ADMIN, `select public.admin_moderate_product_review('${ra}', 'publish')`);
  console.log("réponse publique, moyenne et % de recommandation, modification = nouvelle relecture : OK");

  // Photos : seulement depuis son propre dossier ; 3 au plus
  const base = "https://x.supabase.co/storage/v1/object/public/catalog/reviews/";
  await assert.rejects(insertAs(Z, loupe, `, array['${base}${A}/a.webp']`), /invalid_photo/);
  await insertAs(Z, loupe, `, array['${base}${Z}/a.webp']`);
  await assert.rejects(as("authenticated", Z, `update public.product_reviews set photos = array['${base}${Z}/1.webp','${base}${Z}/2.webp','${base}${Z}/3.webp','${base}${Z}/4.webp'] where product_id = '${loupe}'`), /check|cardinality/);
  console.log("photos : dossier du client seulement, 3 au plus : OK");

  // Limite : 5 nouveaux avis par heure
  const prods = (await db.query("select id from public.products where id not in ($1, $2) limit 5", [watch, loupe])).rows.map((r) => r.id);
  await db.exec(`update public.product_reviews set created_at = now() - interval '2 hours' where user_id = '${Z}'`);
  for (const p of prods.slice(0, 5)) await insertAs(Z, p);
  await assert.rejects(insertAs(Z, (await db.query("select id from public.products where id not in (select product_id from public.product_reviews where user_id = $1) limit 1", [Z])).rows[0].id), /too_many_reviews/);
  console.log("limite : 5 nouveaux avis par heure et par client : OK");

  // Signalement : une fois par visiteur ; 3 visiteurs → de nouveau « En attente »
  for (const c of ["a", "b", "b"]) await db.query("select public.report_product_review($1, $2)", [ra, c.repeat(64)]);
  assert.equal((await db.query("select report_count, status from public.product_reviews where id = $1", [ra])).rows[0].report_count, 2);
  await db.query("select public.report_product_review($1, $2)", [ra, "c".repeat(64)]);
  assert.equal((await db.query("select status from public.product_reviews where id = $1", [ra])).rows[0].status, "pending");
  await assert.rejects(as("anon", "", `select public.report_product_review('${ra}', '${"d".repeat(64)}')`), /permission denied/);
  console.log("signalement : un par visiteur, 3 signalements → retiré en attente de relecture : OK");

  // Admin : liste et compteur ; vendeur et client refusés ; produits reçus à noter
  assert.ok((await as("authenticated", ADMIN, "select public.admin_pending_reviews_count() as n")).rows[0].n >= 1);
  await assert.rejects(as("authenticated", A, "select * from public.admin_product_reviews()"), /forbidden/);
  const toRate = (await as("authenticated", A, "select * from public.my_reviewable_products()")).rows;
  assert.ok(!toRate.some((r) => r.product_id === watch));
  await as("authenticated", A, `delete from public.product_reviews where id = '${ra}'`);
  assert.ok((await as("authenticated", A, "select * from public.my_reviewable_products()")).rows.some((r) => r.product_id === watch));
  await db.exec(`set role authenticated; select set_config('test.uid', '${ADMIN}', false); select set_config('request.jwt.claims', '{"role":"authenticated","email":"gerant@test"}', false);`);
  await db.query(`select public.admin_moderate_product_review('${rz}', 'hide')`);
  await db.exec(`reset role; select set_config('test.uid', '${BASE}', false); select set_config('request.jwt.claims', '', false);`);
  assert.ok(Number((await db.query("select count(*) as n from public.activity_log where entity = 'avis produit'")).rows[0].n) >= 1);
  await load();
  console.log("admin : liste et compteur réservés ; produits reçus à noter ; modération au journal ; migration rejouable : OK");
  console.log("TESTS AVIS PRODUITS : OK");
}

// ===================== Carnet d'adresses =====================
{
  const A = "00000000-0000-0000-0000-0000000000a1";
  const Z = "00000000-0000-0000-0000-0000000000e9";
  const add = (uid, label, extra = "") =>
    as("authenticated", uid, `insert into public.customer_addresses (label, recipient_name, phone, zone_id, city, address, instructions${extra ? ", lat, lng" : ""}) values ('${label}', 'Aminata <b>Coulibaly</b>', '66112233', 'bamako-commune-1', 'Kalaban', 'Rue 10, derrière la pharmacie', 'Appeler en arrivant'${extra}) returning id, is_default, recipient_name`);

  // Visiteur : ni lecture ni écriture
  await assert.rejects(as("anon", "", "select * from public.customer_addresses"), /permission denied/);
  await assert.rejects(as("anon", "", "insert into public.customer_addresses (recipient_name, phone, zone_id, address) values ('Pirate', '66112233', 'bamako-commune-1', 'Rue X')"), /permission denied/);

  const home = (await add(A, "Maison", ", 12.6392, -8.0029")).rows[0];
  assert.equal(home.is_default, true); // première adresse = par défaut
  assert.equal(home.recipient_name, "Aminata Coulibaly"); // HTML retiré
  const office = (await add(A, "Bureau")).rows[0];
  assert.equal(office.is_default, false);
  await as("authenticated", A, `update public.customer_addresses set is_default = true where id = '${office.id}'`);
  const defaults = (await db.query("select id from public.customer_addresses where user_id = $1 and is_default", [A])).rows;
  assert.deepEqual(defaults.map((d) => d.id), [office.id]);
  await as("authenticated", A, `delete from public.customer_addresses where id = '${office.id}'`);
  assert.equal((await db.query("select is_default from public.customer_addresses where id = $1", [home.id])).rows[0].is_default, true);
  console.log("carnet : première adresse par défaut, une seule par défaut, relais après suppression, HTML retiré : OK");

  // Chacun ses adresses
  assert.equal((await as("authenticated", Z, "select count(*) as n from public.customer_addresses")).rows[0].n, 0);
  assert.equal((await as("authenticated", Z, `update public.customer_addresses set address = 'Piratée' where id = '${home.id}'`)).affectedRows, 0);
  assert.equal((await as("authenticated", Z, `delete from public.customer_addresses where id = '${home.id}'`)).affectedRows, 0);
  await assert.rejects(as("authenticated", Z, `insert into public.customer_addresses (user_id, recipient_name, phone, zone_id, address) values ('${A}', 'Pirate', '66112233', 'bamako-commune-1', 'Rue X')`), /permission denied/);
  await assert.rejects(add(Z, "X', 'x', '1', 'zone-inconnue', 'x', 'xxx', '') --"), /./);
  await assert.rejects(as("authenticated", A, `update public.customer_addresses set user_id = '${Z}' where id = '${home.id}'`), /permission denied/);
  console.log("RLS : un client ne lit, ne modifie ni ne supprime jamais les adresses d'un autre : OK");

  // Validation et limite de 10
  await assert.rejects(as("authenticated", Z, "insert into public.customer_addresses (recipient_name, phone, zone_id, address) values ('Zoé', '123', 'bamako-commune-1', 'Rue 1')"), /check/);
  await assert.rejects(as("authenticated", Z, "insert into public.customer_addresses (recipient_name, phone, zone_id, address, lat) values ('Zoé', '66112233', 'bamako-commune-1', 'Rue 1', 12.6)"), /check/);
  for (let i = 0; i < 10; i++) await add(Z, `A${i}`);
  await assert.rejects(add(Z, "A10"), /too_many_addresses/);
  console.log("validation (téléphone, position complète) et 10 adresses au plus : OK");

  // Commande : copie des consignes et de la position, une fois, sur SA commande seulement
  const watch = (await db.query("select id from public.products where slug = 'montre-connectee-yesido-io22'")).rows[0].id;
  const customer = JSON.stringify({ name: "Aminata Coulibaly", phone: "66112233", zone_id: "bamako-commune-1", city: "Kalaban", address: "Rue 10, derrière la pharmacie" });
  const o = (await as("authenticated", A, `select * from public.place_order('${customer}'::jsonb, '[{"product_id":"${watch}","qty":1}]'::jsonb, 'home', 'cod')`)).rows[0];
  await assert.rejects(as("anon", "", `select public.set_order_delivery_details('${o.order_id}', 'x')`), /permission denied/);
  assert.equal((await as("authenticated", Z, `select public.set_order_delivery_details('${o.order_id}', 'Pirate', 1, 1) as ok`)).rows[0].ok, false);
  assert.equal((await as("authenticated", A, `select public.set_order_delivery_details('${o.order_id}', '<i>Appeler</i> en arrivant', 12.6392, -8.0029) as ok`)).rows[0].ok, true);
  assert.equal((await as("authenticated", A, `select public.set_order_delivery_details('${o.order_id}', 'Changé', 1, 1) as ok`)).rows[0].ok, false);
  const saved = (await db.query("select delivery_instructions, delivery_lat, delivery_lng, address, city from public.orders where id = $1", [o.order_id])).rows[0];
  assert.deepEqual([saved.delivery_instructions, Number(saved.delivery_lat), Number(saved.delivery_lng)], ["Appeler en arrivant", 12.6392, -8.0029]);
  // Le carnet change ou disparaît : la commande garde sa copie
  await as("authenticated", A, `update public.customer_addresses set address = 'Nouvelle adresse', instructions = 'Autre' where id = '${home.id}'`);
  await as("authenticated", A, `delete from public.customer_addresses where id = '${home.id}'`);
  const after = (await db.query("select address, city, delivery_instructions from public.orders where id = $1", [o.order_id])).rows[0];
  assert.deepEqual([after.address, after.city, after.delivery_instructions], ["Rue 10, derrière la pharmacie", "Kalaban", "Appeler en arrivant"]);
  console.log("commande : consignes et position copiées une seule fois, sur sa commande ; carnet modifié ou vidé sans effet sur la commande : OK");

  // Sans adresse enregistrée : commande exactement comme avant
  const plain = (await as("authenticated", Z, `select * from public.place_order('${customer}'::jsonb, '[{"product_id":"${watch}","qty":1}]'::jsonb, 'pickup', 'cod')`)).rows[0];
  const p = (await db.query("select delivery_instructions, delivery_lat from public.orders where id = $1", [plain.order_id])).rows[0];
  assert.deepEqual([p.delivery_instructions, p.delivery_lat], [null, null]);
  await load();
  console.log("commande sans carnet : identique à avant ; migration rejouable : OK");
  console.log("TESTS CARNET D'ADRESSES : OK");
}

// =============================================================================
// Migration 26 : renforcement de la sécurité
// =============================================================================
{
  rateGuard = true;
  await load();
  const R = "00000000-0000-0000-0000-00000000aa26";
  const R2 = "00000000-0000-0000-0000-00000000bb26";
  await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, 'rafale@test', now()), ($2, 'autre@test', now())", [R, R2]);
  const loupe = (await db.query("insert into public.products (name, slug, price, stock, images, is_active) values ('Produit rafale', 'produit-rafale', 1000, 100, '{/photos/x.webp}', true) returning id")).rows[0].id;
  const customer = JSON.stringify({ name: "Client Rafale", phone: "66112233", zone_id: "bamako-commune-1", city: "Kalaban", address: "Rue 1" });
  const place = (uid) => as("authenticated", uid, `select * from public.place_order('${customer}'::jsonb, '[{"product_id":"${loupe}","qty":1}]'::jsonb, 'pickup', 'cod')`);
  for (let i = 0; i < 5; i++) await place(R);
  const stockBefore = (await db.query("select stock from public.products where id = $1", [loupe])).rows[0].stock;
  await assert.rejects(place(R), /too_many_orders/);
  assert.equal((await db.query("select stock from public.products where id = $1", [loupe])).rows[0].stock, stockBefore, "stock intact après refus");
  await place(R2); // un autre compte n'est pas bloqué
  await db.query("update public.orders set created_at = now() - interval '61 minutes' where user_id = $1", [R]);
  await place(R); // une heure plus tard : de nouveau permis
  await assert.rejects(as("authenticated", R, "select public.orders_rate_guard()"), /permission denied|trigger functions/);
  console.log("commandes : 5 par heure et par compte, refus sans toucher au stock, autres comptes libres, reprise après une heure : OK");

  // Photos d'avis : son dossier seulement, 20 par jour
  const up = (uid, name) => as("authenticated", uid, `insert into storage.objects (bucket_id, name, owner) values ('catalog', '${name}', '${uid}')`);
  await assert.rejects(up(R, `reviews/${R2}/x.webp`), /row-level security/);
  await assert.rejects(up(R, "products/x.webp"), /row-level security/);
  await assert.rejects(as("anon", "", `insert into storage.objects (bucket_id, name) values ('catalog', 'reviews/x/y.webp')`), /permission denied|row-level security/);
  for (let i = 0; i < 20; i++) await up(R, `reviews/${R}/p${i}.webp`);
  await assert.rejects(up(R, `reviews/${R}/p20.webp`), /row-level security/);
  await up(R2, `reviews/${R2}/a.webp`);
  await db.query("update storage.objects set created_at = now() - interval '25 hours' where name like $1", [`reviews/${R}/%`]);
  await up(R, `reviews/${R}/lendemain.webp`);
  await assert.rejects(as("anon", "", "select public.review_photo_quota_ok()"), /permission denied/);
  console.log("photos d'avis : son dossier seulement, 20 par jour et par client : OK");

  await load();
  assert.equal(await count("select count(*) as n from pg_trigger where tgname = 'orders_rate_guard'"), 1);
  console.log("migration 26 rejouable : OK");
  console.log("TESTS RENFORCEMENT : OK");
}

// =============================================================================
// Migration 27 : comptes clients dans l'admin
// =============================================================================
const asJwt = async (uid, email, q, settings = {}) => {
  const extra = Object.entries(settings).map(([k, v]) => `select set_config('${k}', '${v}', false);`).join(" ");
  await db.exec(`set role authenticated; select set_config('test.uid', '${uid}', false); select set_config('request.jwt.claims', '${JSON.stringify({ role: "authenticated", email, sub: uid })}', false); ${extra}`);
  try {
    return await db.query(q);
  } finally {
    const reset = Object.keys(settings).map((k) => `select set_config('${k}', '', false);`).join(" ");
    await db.exec(`reset role; select set_config('test.uid', '${BASE}', false); select set_config('request.jwt.claims', '', false); ${reset}`);
  }
};
const OWNER = "00000000-0000-0000-0000-0000000027a1";
const MANAGER = "00000000-0000-0000-0000-0000000027a2";
const SELLER = "00000000-0000-0000-0000-0000000027a3";
{
  const C1 = "00000000-0000-0000-0000-0000000027c1";
  const C2 = "00000000-0000-0000-0000-0000000027c2";
  const C3 = "00000000-0000-0000-0000-0000000027c3";
  await db.query(
    `insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, created_at) values
      ($1, 'proprio27@test', now(), '{}', '{}', now()), ($2, 'gerant27@test', now(), '{}', '{}', now()), ($3, 'vendeur27@test', now(), '{}', '{}', now()),
      ($4, 'awa27@test', now(), '{"full_name":"Awa Traoré","phone":"66270001"}', '{"provider":"email"}', now()),
      ($5, 'moussa27@test', now(), '{"full_name":"Moussa Keïta"}', '{"provider":"google"}', now() - interval '40 days'),
      ($6, 'sans-confirmation27@test', null, '{"full_name":"Zoé Coulibaly","phone":"66270003"}', '{"provider":"email"}', now() - interval '2 days')`,
    [OWNER, MANAGER, SELLER, C1, C2, C3],
  );
  await db.query("insert into public.admins (user_id, role) values ($1, 'owner'), ($2, 'manager'), ($3, 'seller')", [OWNER, MANAGER, SELLER]);
  const prod = (await db.query("insert into public.products (name, slug, price, stock, images, is_active) values ('Produit comptes', 'produit-comptes-27', 5000, 50, '{/photos/x.webp}', true) returning id")).rows[0].id;
  const cust = JSON.stringify({ name: "Awa Traoré", phone: "66270001", zone_id: "bamako-commune-1", city: "Kalaban", address: "Rue 27" });
  const buy = (uid) => asJwt(uid, "client@test", `select * from public.place_order('${cust}'::jsonb, '[{"product_id":"${prod}","qty":1}]'::jsonb, 'pickup', 'cod')`);
  const o1 = (await buy(C1)).rows[0];
  await db.query("update public.orders set status = 'livree' where id = $1", [o1.order_id]);
  await asJwt(C1, "awa27@test", "insert into public.customer_addresses (recipient_name, phone, zone_id, address) values ('Awa', '66270001', 'bamako-commune-1', 'Rue 27, porte 3')");
  await db.query("insert into public.repair_requests (customer_name, phone, device, issue) values ('Awa', '66270001', 'Tecno Spark', 'Écran cassé')");

  const LIST = "public.admin_customer_accounts_list";
  // Personne d'autre que le propriétaire et le gérant
  for (const f of [`${LIST}()`, `public.admin_customer_account_detail('${C1}')`, "public.admin_customer_accounts_export()", `public.admin_set_customer_suspended('${C1}', true)`, `public.owner_delete_customer('${C1}')`, "public.admin_new_accounts_stats()"]) {
    await assert.rejects(as("anon", "", `select * from ${f}`), /permission denied/, `anon : ${f}`);
    await assert.rejects(asJwt(C2, "moussa27@test", `select * from ${f}`), /forbidden/, `client : ${f}`);
    await assert.rejects(asJwt(SELLER, "vendeur27@test", `select * from ${f}`), /forbidden/, `vendeur : ${f}`);
  }
  await assert.rejects(as("anon", "", "select * from public.profiles"), /permission denied/);
  await assert.rejects(as("authenticated", C2, "select * from public.customer_accounts_query()"), /permission denied/);
  assert.equal((await asJwt(C2, "moussa27@test", "select count(*)::int n from public.profiles")).rows[0].n, 1, "un client ne lit que son profil");
  console.log("comptes clients : visiteur (permission denied), client et vendeur (forbidden) refusés partout ; requête interne fermée : OK");

  // Liste : équipe exclue, filtres, tri, pagination
  const list = async (args = "") => (await asJwt(MANAGER, "gerant27@test", `select * from ${LIST}(${args})`)).rows;
  const ours = (rows) => rows.map((r) => r.user_id).filter((id) => [C1, C2, C3].includes(id));
  const all = await list("p_limit => 100");
  assert.equal(ours(all).length, 3);
  assert.ok(!all.some((r) => [OWNER, MANAGER, SELLER].includes(r.user_id)), "l'équipe n'apparaît jamais");
  const awa = all.find((r) => r.user_id === C1);
  assert.deepEqual([awa.full_name, awa.phone, awa.provider, awa.email_confirmed, Number(awa.orders_count), Number(awa.total_spent), awa.suspended], ["Awa Traoré", "66270001", "email", true, 1, 5000, false]);
  assert.deepEqual(ours(await list("p_provider => 'google', p_limit => 100")), [C2]);
  assert.deepEqual(ours(await list("p_confirmed => false, p_limit => 100")), [C3]);
  assert.ok(ours(await list("p_has_orders => true, p_limit => 100")).includes(C1));
  assert.ok(!ours(await list("p_has_orders => false, p_limit => 100")).includes(C1));
  assert.deepEqual((await list("p_q => 'keïta'")).map((r) => r.user_id), [C2]);
  assert.deepEqual((await list("p_q => '+223 66 27 00 03'")).map((r) => r.user_id), [C3]);
  const page1 = await list("p_limit => 2, p_offset => 0, p_sort => 'nom'");
  const page2 = await list("p_limit => 2, p_offset => 2, p_sort => 'nom'");
  assert.equal(page1.length, 2);
  assert.equal(Number(page1[0].total_count), all.length, "total de toutes les pages");
  assert.ok(!page2.some((r) => page1.some((x) => x.user_id === r.user_id)), "pages sans doublon");
  assert.ok((await list("p_limit => 5000")).length <= 100, "100 lignes au plus par page");
  console.log("liste : équipe exclue, filtres (méthode, confirmé, commandes), recherche nom / téléphone, tri, pages et total : OK");

  // Fiche : tout ce qui est lié, et consultation journalisée
  const before = await count("select count(*) as n from public.activity_log where action = 'consultation'");
  const d = (await asJwt(MANAGER, "gerant27@test", `select public.admin_customer_account_detail('${C1}') as d`)).rows[0].d;
  assert.equal(d.account.email, "awa27@test");
  assert.equal(d.addresses.length, 1);
  assert.equal(d.orders.length, 1);
  assert.equal(d.repairs.length, 1, "réparation retrouvée par le numéro");
  const log = (await db.query("select actor_email, entity, entity_id, label from public.activity_log where action = 'consultation' order by id desc limit 1")).rows[0];
  assert.equal(await count("select count(*) as n from public.activity_log where action = 'consultation'"), before + 1);
  assert.deepEqual([log.actor_email, log.entity, log.entity_id, log.label], ["gerant27@test", "compte client", C1, "Awa Traoré"]);
  await assert.rejects(asJwt(MANAGER, "gerant27@test", `select public.admin_customer_account_detail('${SELLER}')`), /not_found/);
  console.log("fiche : adresses, commandes, réparations liées ; « consultation » au journal ; l'équipe ne s'y consulte pas : OK");

  // Export : journalisé avec le nombre de comptes
  const exp = (await asJwt(MANAGER, "gerant27@test", "select * from public.admin_customer_accounts_export(p_has_orders => true)")).rows;
  assert.ok(exp.some((r) => r.user_id === C1));
  const el = (await db.query("select label, changes from public.activity_log where action = 'export' order by id desc limit 1")).rows[0];
  assert.equal(el.label, `${exp.length} compte${exp.length > 1 ? "s" : ""}`);
  assert.equal(el.changes["avec commande"], true);
  console.log("export : filtres respectés, journalisé avec le nombre de comptes : OK");

  // Suspension : connexion refusée, sessions fermées, plus de commande ni d'adresse
  assert.equal(await count(`select count(*) as n from auth.sessions where user_id = '${C1}'`), 1);
  await asJwt(MANAGER, "gerant27@test", `select public.admin_set_customer_suspended('${C1}', true, '<b>Fraude</b> signalée')`);
  const s1 = (await db.query("select p.suspended_at, p.suspended_reason, p.suspended_by, u.banned_until from public.profiles p join auth.users u on u.id = p.id where p.id = $1", [C1])).rows[0];
  assert.ok(s1.suspended_at && s1.banned_until);
  assert.deepEqual([s1.suspended_reason, s1.suspended_by], ["Fraude signalée", "gerant27@test"]);
  assert.equal(await count(`select count(*) as n from auth.sessions where user_id = '${C1}'`), 0, "sessions fermées");
  await assert.rejects(buy(C1), /account_suspended/);
  await assert.rejects(asJwt(C1, "awa27@test", "insert into public.customer_addresses (recipient_name, phone, zone_id, address) values ('Awa', '66270001', 'bamako-commune-1', 'Autre rue')"), /account_suspended/);
  assert.deepEqual(ours(await list("p_suspended => true, p_limit => 100")), [C1]);
  await assert.rejects(asJwt(MANAGER, "gerant27@test", `select public.admin_set_customer_suspended('${SELLER}', true)`), /not_a_customer/);
  await asJwt(MANAGER, "gerant27@test", `select public.admin_set_customer_suspended('${C1}', false)`);
  assert.equal((await db.query("select banned_until from auth.users where id = $1", [C1])).rows[0].banned_until, null);
  await buy(C1); // réactivé : peut de nouveau commander
  const acts = (await db.query("select action from public.activity_log where entity = 'compte client' and entity_id = $1 order by id", [C1])).rows.map((r) => r.action);
  assert.deepEqual(acts.slice(-2), ["suspension", "réactivation"]);
  console.log("suspension : connexion bannie, sessions fermées, commande et adresse refusées, équipe protégée ; réactivation ; journalisées : OK");

  // Suppression définitive : propriétaire seul, jamais pendant une commande en cours
  await assert.rejects(asJwt(MANAGER, "gerant27@test", `select public.owner_delete_customer('${C2}')`), /forbidden/);
  await assert.rejects(asJwt(OWNER, "proprio27@test", `select public.owner_delete_customer('${C1}')`), /order_in_progress/);
  await assert.rejects(asJwt(OWNER, "proprio27@test", `select public.owner_delete_customer('${MANAGER}')`), /not_a_customer/);
  await db.query("update public.orders set status = 'livree' where user_id = $1", [C1]);
  await asJwt(OWNER, "proprio27@test", `select public.owner_delete_customer('${C1}')`);
  assert.equal(await count(`select count(*) as n from auth.users where id = '${C1}'`), 0);
  assert.equal(await count(`select count(*) as n from public.customer_addresses where user_id = '${C1}'`), 0);
  assert.equal(await count(`select count(*) as n from public.orders where id = '${o1.order_id}' and user_id is null`), 1, "commande gardée, détachée");
  const dl = (await db.query("select actor_email, label from public.activity_log where action = 'suppression' and entity = 'compte client' order by id desc limit 1")).rows[0];
  assert.deepEqual([dl.actor_email, dl.label], ["proprio27@test", "A*** (a***@test)"]);
  console.log("suppression : propriétaire seul, refusée si commande en cours, commandes gardées détachées, journal sans données personnelles : OK");

  // Tableau de bord : nouveaux comptes
  const ns = (await asJwt(MANAGER, "gerant27@test", "select * from public.admin_new_accounts_stats()")).rows[0];
  assert.ok(Number(ns.today) >= 1 && Number(ns.month) >= Number(ns.week) && Number(ns.week) >= Number(ns.today));
  console.log(`tableau de bord : nouveaux comptes aujourd'hui ${ns.today}, semaine ${ns.week}, mois ${ns.month} : OK`);

  await load();
  assert.equal(await count("select count(*) as n from pg_trigger where tgname = 'orders_suspended_guard'"), 1);
  console.log("migration 27 rejouable : OK");
  console.log("TESTS COMPTES CLIENTS : OK");
}

// =============================================================================
// Migration 28 : double authentification obligatoire pour l'équipe
// =============================================================================
{
  const C2 = "00000000-0000-0000-0000-0000000027c2"; // client de la série 27
  const asManager = (q, s = {}) => asJwt(MANAGER, "gerant27@test", q, s);
  const asOwner = (q, s = {}) => asJwt(OWNER, "proprio27@test", q, s);
  const asSeller = (q, s = {}) => asJwt(SELLER, "vendeur27@test", q, s);
  const AAL1 = { "test.aal": "aal1" };

  // Mot de passe seul (aal1) : membre reconnu, mais aucun droit nulle part
  const g1 = (await asManager("select public.staff_gate() as g", AAL1)).rows[0].g;
  assert.deepEqual([g1.member, g1.role, g1.aal, g1.ok], [true, "manager", "aal1", false]);
  for (const f of ["is_staff", "is_admin", "is_owner"]) assert.equal((await asManager(`select public.${f}() as ok`, AAL1)).rows[0].ok, false, `${f} à aal1`);
  assert.equal((await asManager("select public.staff_role() as r", AAL1)).rows[0].r, null);
  assert.equal((await asManager("select count(*)::int n from public.orders", AAL1)).rows[0].n, 0, "aucune commande lisible");
  assert.equal((await asManager("select count(*)::int n from public.repair_requests", AAL1)).rows[0].n, 0, "aucune réparation lisible");
  assert.equal((await asManager("select count(*)::int n from public.activity_log", AAL1)).rows[0].n, 0);
  await assert.rejects(asManager("select * from public.admin_customer_accounts_list()", AAL1), /forbidden/);
  await assert.rejects(asManager("select public.admin_dashboard_stats()", AAL1), /forbidden/);
  await assert.rejects(asSeller("select public.admin_set_stock((select id from public.products limit 1), 3)", AAL1), /forbidden/);
  const upd = await asManager("update public.products set price = 1 where slug = 'produit-comptes-27' returning id", AAL1);
  assert.equal(upd.rows.length, 0, "aucune modification de produit");
  await assert.rejects(asManager("insert into public.categories (name, slug) values ('X', 'x-aal1')", AAL1), /row-level security/);
  await assert.rejects(asJwt(OWNER, "proprio27@test", "insert into storage.objects (bucket_id, name) values ('catalog', 'products/aal1.webp')", AAL1), /row-level security/);
  // … puis le code (aal2) : tout redevient accessible
  assert.equal((await asManager("select public.is_admin() as ok")).rows[0].ok, true);
  assert.ok((await asManager("select count(*)::int n from public.orders")).rows[0].n > 0);
  console.log("mot de passe seul (aal1) : lecture, écriture, fonctions et photos refusées ; avec le code (aal2) : accès : OK");

  // Un client connecté (même en aal2) n'est jamais de l'équipe ; sa session n'est pas concernée
  assert.deepEqual((await asJwt(C2, "moussa27@test", "select public.staff_gate() as g")).rows[0].g, { member: false });
  assert.equal((await asJwt(C2, "moussa27@test", "select count(*)::int n from public.profiles", AAL1)).rows[0].n, 1, "client en aal1 : son profil, comme avant");

  // Session fermée (déconnexion de tous les appareils) ou session d'un autre : refus immédiat
  const OTHER_SESSION = "00000000-0000-0000-0000-0000000005e5";
  await db.query("insert into auth.sessions (id, user_id) values ($1, $2)", [OTHER_SESSION, C2]);
  assert.equal((await asManager("select public.is_admin() as ok", { "test.session": OTHER_SESSION })).rows[0].ok, false, "jeton avec la session d'un autre");
  assert.equal((await asManager("select public.is_admin() as ok", { "test.session": "pas-un-uuid" })).rows[0].ok, false);
  await db.query("delete from auth.sessions where user_id = $1", [MANAGER]);
  assert.equal((await asManager("select public.is_admin() as ok")).rows[0].ok, false, "session supprimée");
  assert.equal((await asManager("select public.staff_gate() as g")).rows[0].g.session_valid, false);
  await db.query("insert into auth.sessions (id, user_id) values ($1, $1)", [MANAGER]);
  assert.equal((await asManager("select public.is_admin() as ok")).rows[0].ok, true);
  console.log("session fermée ou d'un autre compte : refus immédiat, même avec un jeton aal2 encore valide : OK");

  // Limites : 5 mauvais codes → 15 minutes de blocage ; fonctions réservées au serveur
  for (const f of ["staff_auth_failed('code', 'x', 5, 15)", "staff_auth_locked_until('code', 'x')", "staff_auth_succeeded('code', 'x')", "service_reset_staff_mfa('x')"]) {
    await assert.rejects(as("anon", "", `select public.${f}`), /permission denied/);
    await assert.rejects(asManager(`select public.${f}`), /permission denied/);
  }
  await assert.rejects(as("anon", "", "select * from public.staff_auth_locks"), /permission denied/);
  const svc = (q) => db.query(q); // clé de service (rôle propriétaire de la base dans le harnais)
  for (let i = 0; i < 4; i++) assert.equal((await svc(`select public.staff_auth_failed('code', '${MANAGER}', 5, 15) as u`)).rows[0].u, null, `essai ${i + 1}`);
  assert.equal((await asManager("select public.is_admin() as ok")).rows[0].ok, true, "4 échecs : pas encore bloqué");
  const until = (await svc(`select public.staff_auth_failed('code', '${MANAGER}', 5, 15) as u`)).rows[0].u;
  assert.ok(until && until - Date.now() > 14 * 60_000, "5e échec : bloqué 15 minutes");
  assert.ok((await svc(`select public.staff_auth_locked_until('code', '${MANAGER}') as u`)).rows[0].u);
  assert.equal((await asManager("select public.is_admin() as ok")).rows[0].ok, false, "bloqué : même la session ouverte n'a plus accès");
  assert.ok((await asManager("select public.staff_gate() as g")).rows[0].g.locked_until);
  await svc(`update public.staff_auth_locks set locked_until = now() - interval '1 second' where client = '${MANAGER}'`);
  assert.equal((await asManager("select public.is_admin() as ok")).rows[0].ok, true, "15 minutes plus tard : débloqué");
  // Les échecs anciens ne comptent plus ; une réussite remet à zéro
  for (let i = 0; i < 4; i++) await svc(`select public.staff_auth_failed('code', '${MANAGER}', 5, 15)`);
  await svc(`update public.staff_auth_attempts set created_at = now() - interval '16 minutes' where client = '${MANAGER}'`);
  assert.equal((await svc(`select public.staff_auth_failed('code', '${MANAGER}', 5, 15) as u`)).rows[0].u, null, "fenêtre de 15 minutes glissante");
  await svc(`select public.staff_auth_succeeded('code', '${MANAGER}')`);
  assert.equal(await count(`select count(*) as n from public.staff_auth_attempts where client = '${MANAGER}'`), 0);
  // Mot de passe : par e-mail (5) et par adresse IP (20), indépendants
  for (let i = 0; i < 4; i++) await svc("select public.staff_auth_failed('password_email', 'empreinte-email-1', 5, 15)");
  assert.ok((await svc("select public.staff_auth_failed('password_email', 'empreinte-email-1', 5, 15) as u")).rows[0].u);
  assert.equal((await svc("select public.staff_auth_locked_until('password_email', 'empreinte-email-2') as u")).rows[0].u, null);
  console.log("blocage : 5 mauvais codes → 15 minutes (session coupée aussi), fenêtre glissante, remise à zéro ; mot de passe par e-mail ; réservé au serveur : OK");

  // Connexion journalisée
  await asManager("select public.staff_log_login()");
  assert.equal((await db.query("select action, actor_email from public.activity_log order by id desc limit 1")).rows[0].action, "connexion");
  await assert.rejects(asManager("select public.staff_log_login()", AAL1), /forbidden/);

  // Réinitialisation par le propriétaire : gérant ou vendeur, jamais soi-même ni un propriétaire
  await db.query("insert into auth.mfa_factors (user_id, friendly_name) values ($1, 'Téléphone'), ($1, 'Tablette'), ($2, 'Téléphone')", [SELLER, OWNER]);
  const team = (await asOwner("select * from public.owner_team_mfa()")).rows;
  assert.equal(Number(team.find((t) => t.user_id === SELLER).factors), 2);
  await assert.rejects(asManager("select * from public.owner_team_mfa()"), /forbidden/);
  await assert.rejects(asManager(`select public.owner_reset_member_mfa('${SELLER}')`), /forbidden/);
  await assert.rejects(asOwner(`select public.owner_reset_member_mfa('${OWNER}')`), /not_found/);
  await asOwner(`select public.owner_reset_member_mfa('${SELLER}')`);
  assert.equal(await count(`select count(*) as n from auth.mfa_factors where user_id = '${SELLER}'`), 0, "appareils effacés");
  assert.equal(await count(`select count(*) as n from auth.sessions where user_id = '${SELLER}'`), 0, "sessions fermées");
  assert.equal((await asSeller("select public.is_staff() as ok")).rows[0].ok, false, "le vendeur doit se reconnecter et réactiver");
  const rl = (await db.query("select actor_email, action, label from public.activity_log order by id desc limit 1")).rows[0];
  assert.deepEqual([rl.actor_email, rl.action, rl.label], ["proprio27@test", "sécurité", "a réinitialisé la double authentification de vendeur27@test"]);
  // Script du serveur (clé de service)
  await db.query("insert into auth.sessions (id, user_id) values ($1, $1)", [SELLER]);
  await db.query("insert into auth.mfa_factors (user_id, friendly_name) values ($1, 'Nouveau')", [SELLER]);
  assert.equal((await svc("select public.service_reset_staff_mfa('VENDEUR27@test') as u")).rows[0].u, SELLER);
  assert.equal(await count(`select count(*) as n from auth.mfa_factors where user_id = '${SELLER}'`), 0);
  assert.equal((await db.query("select actor_email from public.activity_log order by id desc limit 1")).rows[0].actor_email, "serveur");
  await assert.rejects(svc("select public.service_reset_staff_mfa('moussa27@test')"), /not_found/, "un client n'est pas concerné");
  await db.query("insert into auth.sessions (id, user_id) values ($1, $1)", [SELLER]);
  console.log("réinitialisation : propriétaire seul (gérant / vendeur), appareils et sessions effacés, journalisée ; script serveur (clé de service) : OK");

  await load();
  assert.equal((await asManager("select public.is_admin() as ok")).rows[0].ok, true);
  console.log("migration 28 rejouable : OK");
  console.log("TESTS DOUBLE AUTHENTIFICATION : OK");
}

// Actions très sensibles : code saisi il y a moins de 5 minutes (heure « totp » du jeton)
{
  const old = { "test.mfa_at": String(Math.floor(Date.now() / 1000) - 600) };
  const fresh = { "test.mfa_at": String(Math.floor(Date.now() / 1000) - 60) };
  const C2 = "00000000-0000-0000-0000-0000000027c2";
  assert.equal((await asJwt(OWNER, "proprio27@test", "select public.staff_recent_mfa() as ok", old)).rows[0].ok, false);
  assert.equal((await asJwt(OWNER, "proprio27@test", "select public.staff_recent_mfa() as ok", fresh)).rows[0].ok, true);
  assert.equal((await asJwt(OWNER, "proprio27@test", "select public.staff_recent_mfa() as ok", { ...fresh, "test.aal": "aal1" })).rows[0].ok, false);
  await assert.rejects(asJwt(OWNER, "proprio27@test", `select public.owner_delete_customer('${C2}')`, old), /step_up_required/);
  await assert.rejects(asJwt(MANAGER, "gerant27@test", "select * from public.admin_customer_accounts_export()", old), /step_up_required/);
  await assert.rejects(asJwt(OWNER, "proprio27@test", `select public.owner_reset_member_mfa('${SELLER}')`, old), /step_up_required/);
  assert.ok((await asJwt(MANAGER, "gerant27@test", "select * from public.admin_customer_accounts_export()", fresh)).rows.length > 0);
  console.log("actions sensibles (suppression, export, réinitialisation) : code de moins de 5 minutes exigé : OK");
}

// =============================================================================
// Migration 29 : session de l'équipe limitée à 12 heures
// =============================================================================
{
  const C2 = "00000000-0000-0000-0000-0000000027c2";
  const age = (uid, interval) => db.query(`update auth.sessions set created_at = now() - interval '${interval}' where user_id = $1`, [uid]);
  // Horloge simulée : la session du gérant a été ouverte il y a 11 h 59
  await age(MANAGER, "11 hours 59 minutes");
  assert.equal((await asJwt(MANAGER, "gerant27@test", "select public.is_admin() as ok")).rows[0].ok, true, "11 h 59 : encore valable");
  const g = (await asJwt(MANAGER, "gerant27@test", "select public.staff_gate() as g")).rows[0].g;
  assert.equal(new Date(g.session_expires_at) - new Date(g.session_started_at), 12 * 3600_000, "fin = début + 12 h");
  // … 12 h 01 : plus rien, même avec un jeton aal2 rafraîchi (Supabase prolonge le jeton, pas la session)
  await age(MANAGER, "12 hours 1 minute");
  for (const f of ["is_staff", "is_admin"]) assert.equal((await asJwt(MANAGER, "gerant27@test", `select public.${f}() as ok`)).rows[0].ok, false, `${f} après 12 h`);
  assert.equal((await asJwt(MANAGER, "gerant27@test", "select count(*)::int n from public.orders")).rows[0].n, 0, "aucune commande lisible");
  await assert.rejects(asJwt(MANAGER, "gerant27@test", "select * from public.admin_customer_accounts_list()"), /permission denied/);
  await assert.rejects(asJwt(MANAGER, "gerant27@test", "select public.admin_dashboard_stats()"), /forbidden/);
  const g2 = (await asJwt(MANAGER, "gerant27@test", "select public.staff_gate() as g")).rows[0].g;
  assert.deepEqual([g2.member, g2.session_valid, g2.ok], [true, false, false]);
  // Nouvelle connexion (nouvelle session) : accès rendu
  await db.query("delete from auth.sessions where user_id = $1", [MANAGER]);
  await db.query("insert into auth.sessions (id, user_id) values ($1, $1)", [MANAGER]);
  assert.equal((await asJwt(MANAGER, "gerant27@test", "select public.is_admin() as ok")).rows[0].ok, true);
  // Le compte client n'est pas concerné : session de 30 jours, accès à ses données inchangé
  await age(C2, "30 days");
  assert.equal((await asJwt(C2, "moussa27@test", "select count(*)::int n from public.profiles", { "test.aal": "aal1" })).rows[0].n, 1);
  console.log("session : 11 h 59 acceptée, 12 h 01 refusée partout (lecture, fonctions) malgré un jeton rafraîchi, nouvelle connexion acceptée ; clients non concernés : OK");

  // Rôles : nouveau code exigé pour donner un accès ou changer un rôle
  const old = { "test.mfa_at": String(Math.floor(Date.now() / 1000) - 600) };
  await assert.rejects(asJwt(OWNER, "proprio27@test", `select public.owner_set_role('${SELLER}', 'manager')`, old), /step_up_required/);
  await assert.rejects(asJwt(OWNER, "proprio27@test", "select public.owner_add_member('moussa27@test', 'seller')", old), /step_up_required/);
  await asJwt(OWNER, "proprio27@test", `select public.owner_set_role('${SELLER}', 'manager')`);
  await asJwt(OWNER, "proprio27@test", `select public.owner_set_role('${SELLER}', 'seller')`);
  assert.equal((await as("anon", "", "select public.staff_session_hours() as h")).rows[0].h, 12);
  console.log("rôles : ajout d'un membre et changement de rôle exigent un code de moins de 5 minutes : OK");

  await load();
  // Rejouer SEULES les migrations 27 puis 28 (fichiers isolés) sur une base à jour :
  // leurs versions d'attente ne doivent remplacer ni le code récent ni la limite de 12 h.
  for (const f of ["20261128002700_admin_customer_accounts.sql", "20261128002800_staff_mfa.sql"]) {
    await db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), "utf8"));
  }
  assert.equal((await asJwt(OWNER, "proprio27@test", "select public.staff_recent_mfa() as ok", old)).rows[0].ok, false, "code ancien toujours refusé");
  await age(MANAGER, "12 hours 1 minute");
  assert.equal((await asJwt(MANAGER, "gerant27@test", "select public.is_admin() as ok")).rows[0].ok, false, "12 h toujours appliquées");
  assert.ok((await asJwt(MANAGER, "gerant27@test", "select public.staff_gate() as g")).rows[0].g.session_expires_at, "heure de fin toujours fournie");
  await db.query("delete from auth.sessions where user_id = $1", [MANAGER]);
  await db.query("insert into auth.sessions (id, user_id) values ($1, $1)", [MANAGER]);
  console.log("migration 29 rejouable ; migrations 27 et 28 rejouées seules : code récent et 12 heures conservés : OK");
  console.log("TESTS SESSION 12 HEURES : OK");
}

// =============================================================================
// Migration 30 : anti-doublon de commande (clé d'idempotence)
// =============================================================================
{
  const U = "00000000-0000-0000-0000-0000000030c1";
  const U2 = "00000000-0000-0000-0000-0000000030c2";
  await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, 'doublon@test', now()), ($2, 'doublon2@test', now())", [U, U2]);
  const pid = (await db.query("insert into public.products (name, slug, price, stock, images, is_active) values ('Produit doublon', 'produit-doublon', 2000, 10, '{/photos/x.webp}', true) returning id")).rows[0].id;
  const customer = JSON.stringify({ name: "Client Doublon", phone: "66112244", zone_id: "bamako-commune-1", city: "Kalaban", address: "Rue 2" });
  const items = (qty) => `'[{"product_id":"${pid}","qty":${qty}}]'::jsonb`;
  const once = (uid, key, qty = 2) => as("authenticated", uid, `select * from public.place_order_once('${key}', '${customer}'::jsonb, ${items(qty)}, 'pickup', 'cod')`);
  const stock = async () => (await db.query("select stock from public.products where id = $1", [pid])).rows[0].stock;
  const K1 = "11111111-3030-4030-8030-000000000001";
  const K2 = "11111111-3030-4030-8030-000000000002";

  const a = (await once(U, K1)).rows[0];
  assert.equal(a.replayed, false);
  assert.equal(await stock(), 8, "stock réservé une fois");
  // Double clic / nouvel essai après une réponse perdue : même clé → même commande, stock intact
  const b = (await once(U, K1)).rows[0];
  const c = (await once(U, K1, 5)).rows[0]; // même clé, panier différent : jamais une 2e commande
  assert.deepEqual([b.order_id, b.order_number, b.replayed, c.order_id, c.replayed], [a.order_id, a.order_number, true, a.order_id, true]);
  assert.equal(await stock(), 8, "aucune réservation de plus");
  assert.equal(await count(`select count(*) as n from public.orders where user_id = '${U}'`), 1);
  assert.equal(await count(`select count(*) as n from public.order_status_history where order_id = '${a.order_id}'`), 1, "historique : une seule ligne");
  // Nouvelle clé = nouvelle commande ; même clé pour un autre compte = sa propre commande
  const d = (await once(U, K2)).rows[0];
  assert.notEqual(d.order_id, a.order_id);
  const e = (await once(U2, K1)).rows[0];
  assert.equal(e.replayed, false);
  assert.notEqual(e.order_id, a.order_id);
  assert.equal(await stock(), 4);
  console.log("même clé (double clic, réponse perdue, panier changé) : une seule commande, stock réservé une fois ; nouvelle clé ou autre compte : nouvelle commande : OK");

  // Refus : visiteur, clé absente ; une commande refusée (stock) ne « consomme » pas la clé
  await assert.rejects(as("anon", "", `select * from public.place_order_once('${K1}', '${customer}'::jsonb, ${items(1)}, 'pickup', 'cod')`), /permission denied/);
  await assert.rejects(as("authenticated", U, `select * from public.place_order_once(null, '${customer}'::jsonb, ${items(1)}, 'pickup', 'cod')`), /invalid_idempotency_key/);
  const K3 = "11111111-3030-4030-8030-000000000003";
  await assert.rejects(once(U, K3, 15), /insufficient_stock/);
  assert.equal((await once(U, K3, 1)).rows[0].replayed, false, "après un refus, la même clé peut commander");
  // place_order directe (version précédente du site) : toujours permise, sans clé
  const direct = (await as("authenticated", U2, `select * from public.place_order('${customer}'::jsonb, ${items(1)}, 'pickup', 'cod')`)).rows[0];
  assert.equal((await db.query("select idempotency_key from public.orders where id = $1", [direct.order_id])).rows[0].idempotency_key, null);
  // Garde-fou : index unique (compte, clé), et le client ne pose pas de clé lui-même
  await assert.rejects(db.query("update public.orders set idempotency_key = $1 where id = $2", [K2, (await once(U, "11111111-3030-4030-8030-000000000004", 1)).rows[0].order_id]), /duplicate key|unique/);
  await assert.rejects(as("authenticated", U, `update public.orders set idempotency_key = null where user_id = '${U}'`), /permission denied/);
  await assert.rejects(as("authenticated", U, "select public.orders_set_idempotency_key()"), /permission denied|trigger functions/);
  console.log("refus : visiteur, clé absente ; clé libre après un refus ; place_order directe inchangée ; index unique ; colonne non modifiable : OK");

  await load();
  assert.equal((await once(U, K1)).rows[0].order_id, a.order_id, "rejouable : la clé retrouve toujours sa commande");
  console.log("migration 30 rejouable : OK");
  console.log("TESTS ANTI-DOUBLON : OK");
}

// =============================================================================
// Migration 31 : mode maintenance (commandes fermées côté base)
// =============================================================================
{
  const U = "00000000-0000-0000-0000-0000000031c1";
  await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, 'maintenance@test', now())", [U]);
  const pid = (await db.query("insert into public.products (name, slug, price, stock, images, is_active) values ('Produit fermé', 'produit-ferme', 3000, 5, '{/photos/x.webp}', true) returning id")).rows[0].id;
  const customer = JSON.stringify({ name: "Client Fermé", phone: "66112255", zone_id: "bamako-commune-1", city: "Kalaban", address: "Rue 3" });
  const direct = () => as("authenticated", U, `select * from public.place_order('${customer}'::jsonb, '[{"product_id":"${pid}","qty":1}]'::jsonb, 'pickup', 'cod')`);
  const once = (k) => as("authenticated", U, `select * from public.place_order_once('${k}', '${customer}'::jsonb, '[{"product_id":"${pid}","qty":1}]'::jsonb, 'pickup', 'cod')`);
  const stock = async () => (await db.query("select stock from public.products where id = $1", [pid])).rows[0].stock;
  const setMaintenance = (who, email, enabled) =>
    asJwt(who, email, `update public.settings set value = '{"enabled": ${enabled}, "message": "Retour lundi"}'::jsonb where key = 'maintenance'`);

  assert.equal((await as("anon", "", "select public.store_open() as ok")).rows[0].ok, true, "ouverte par défaut");
  // Seuls le propriétaire et le gérant (avec code) changent le réglage ; un client ou un vendeur, non
  await as("authenticated", U, `update public.settings set value = '{"enabled": true}'::jsonb where key = 'maintenance'`);
  await asJwt(SELLER, "vendeur27@test", `update public.settings set value = '{"enabled": true}'::jsonb where key = 'maintenance'`);
  assert.equal((await as("anon", "", "select public.store_open() as ok")).rows[0].ok, true, "client et vendeur sans effet (RLS)");
  await setMaintenance(MANAGER, "gerant27@test", true);
  assert.equal((await as("anon", "", "select public.store_open() as ok")).rows[0].ok, false);
  const log = (await db.query("select actor_email, entity from public.activity_log order by id desc limit 1")).rows[0];
  assert.deepEqual([log.actor_email, log.entity], ["gerant27@test", "réglage"], "inscrit au journal");

  // Aucune commande, par aucun chemin ; stock intact
  await assert.rejects(direct(), /store_closed/);
  await assert.rejects(once("11111111-3131-4031-8031-000000000001"), /store_closed/);
  // Même la clé de service (insertion brute) : le déclencheur passe avant tout autre contrôle
  await assert.rejects(db.query("insert into public.orders (number) values ('X-1')"), /store_closed/);
  assert.equal(await stock(), 5, "stock intact");
  assert.equal(await count(`select count(*) as n from public.orders where user_id = '${U}'`), 0);
  // Les demandes de réparation restent ouvertes
  assert.ok((await db.query(`select * from public.create_repair_request('{"name":"Client Fermé","phone":"66112255","device":"Tecno","issue":"écran cassé"}'::jsonb)`)).rows.length);

  // Réouverture : la même clé commande normalement
  await setMaintenance(MANAGER, "gerant27@test", false);
  assert.equal((await once("11111111-3131-4031-8031-000000000001")).rows[0].replayed, false);
  assert.equal(await stock(), 4);
  // Réglage illisible : boutique ouverte (jamais fermée par erreur)
  await db.query(`update public.settings set value = '{"enabled": "oui"}'::jsonb where key = 'maintenance'`);
  assert.equal((await as("anon", "", "select public.store_open() as ok")).rows[0].ok, true);
  await db.query(`update public.settings set value = '{"enabled": false, "message": ""}'::jsonb where key = 'maintenance'`);
  await assert.rejects(as("authenticated", U, "select public.orders_maintenance_guard()"), /permission denied|trigger functions/);
  console.log("maintenance : réglage par propriétaire / gérant seulement (journalisé), aucune commande par aucun chemin, stock intact, réparations ouvertes, réouverture, réglage illisible = ouverte : OK");

  await load();
  assert.equal((await as("anon", "", "select public.store_open() as ok")).rows[0].ok, true, "rejouable sans écraser le réglage");
  console.log("migration 31 rejouable : OK");
  console.log("TESTS MAINTENANCE : OK");
}

// =============================================================================
// Migration 32 : journal des connexions à l'admin (propriétaire seul)
// =============================================================================
{
  const rec = (email, user, step, outcome, client = "reseau-a-0001") =>
    db.query("select public.staff_login_record($1, $2, $3, $4, 'Chrome · Android', '196.200.12.x', $5) as ok", [email, user, step, outcome, client]);
  await rec("gerant27@test", MANAGER, "password", "bad_password");
  await rec("gerant27@test", MANAGER, "password", "password_ok");
  await rec("gerant27@test", MANAGER, "code", "success");
  await rec("Pirate@Test", null, "password", "bad_password");
  await rec("client@test", "00000000-0000-0000-0000-00000000dead", "password", "not_staff"); // compte inconnu : user_id vidé
  await assert.rejects(rec("x@test", null, "password", "inconnu"), /check constraint|violates/);

  // Lecture : propriétaire avec code seulement ; jamais l'empreinte réseau
  const rows = (await asJwt(OWNER, "proprio27@test", "select email, user_id, step, outcome, device, ip_hint from public.staff_login_events order by id")).rows;
  assert.deepEqual(rows.map((r) => r.outcome), ["bad_password", "password_ok", "success", "bad_password", "not_staff"]);
  assert.equal(rows[3].email, "pirate@test", "e-mail en minuscules");
  assert.equal(rows[4].user_id, null);
  assert.deepEqual([rows[0].device, rows[0].ip_hint], ["Chrome · Android", "196.200.12.x"]);
  await assert.rejects(asJwt(OWNER, "proprio27@test", "select client from public.staff_login_events"), /permission denied/);
  assert.equal((await asJwt(OWNER, "proprio27@test", "select count(*)::int n from public.staff_login_events", { "test.aal": "aal1" })).rows[0].n, 0, "propriétaire sans code : rien");
  for (const [uid, email] of [[MANAGER, "gerant27@test"], [SELLER, "vendeur27@test"]])
    assert.equal((await asJwt(uid, email, "select count(*)::int n from public.staff_login_events")).rows[0].n, 0, `${email} ne lit rien`);
  await assert.rejects(as("anon", "", "select * from public.staff_login_events"), /permission denied/);
  // Personne n'écrit, ne modifie ni n'efface par l'API, pas même le propriétaire
  await assert.rejects(asJwt(OWNER, "proprio27@test", "insert into public.staff_login_events (email, step, outcome) values ('x', 'code', 'success')"), /permission denied/);
  await assert.rejects(asJwt(OWNER, "proprio27@test", "update public.staff_login_events set outcome = 'success'"), /permission denied/);
  await assert.rejects(asJwt(OWNER, "proprio27@test", "delete from public.staff_login_events"), /permission denied/);
  await assert.rejects(asJwt(OWNER, "proprio27@test", "select public.staff_login_record('x', null, 'code', 'success')"), /permission denied/);
  await assert.rejects(as("anon", "", "select public.staff_login_record('x', null, 'code', 'success')"), /permission denied/);
  console.log("lecture : propriétaire avec code seulement (gérant, vendeur, visiteur, propriétaire sans code : rien), empreinte réseau jamais lisible ; écriture par le serveur seul : OK");

  // Garde-fous : 60 lignes par heure et par réseau ; conservation 90 jours
  for (let i = 0; i < 58; i++) await rec("flood@test", null, "password", "bad_password", "reseau-flood");
  assert.equal((await rec("flood@test", null, "password", "bad_password", "reseau-flood")).rows[0].ok, true);
  assert.equal((await rec("flood@test", null, "password", "bad_password", "reseau-flood")).rows[0].ok, true);
  assert.equal((await rec("flood@test", null, "password", "bad_password", "reseau-flood")).rows[0].ok, false, "61e ligne ignorée");
  assert.equal(await count("select count(*) as n from public.staff_login_events where client = 'reseau-flood'"), 60);
  assert.equal((await rec("autre@test", null, "password", "bad_password", "reseau-b")).rows[0].ok, true, "autre réseau libre");
  await db.query("update public.staff_login_events set created_at = now() - interval '91 days' where client = 'reseau-flood'");
  await rec("gerant27@test", MANAGER, "code", "success");
  assert.equal(await count("select count(*) as n from public.staff_login_events where client = 'reseau-flood'"), 0, "plus de 90 jours : effacé");
  console.log("garde-fous : 60 lignes par heure et par réseau, conservation 90 jours : OK");

  await load();
  assert.ok(await count("select count(*) as n from public.staff_login_events") > 0, "rejouable sans effacer le journal");
  console.log("migration 32 rejouable : OK");
  console.log("TESTS JOURNAL DES CONNEXIONS : OK");
}

// =============================================================================
// Migration 33 : prix « à partir de » (variants.price_from), commande sur WhatsApp
// =============================================================================
{
  const U = "00000000-0000-0000-0000-0000000033c1";
  await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, 'prixdes@test', now())", [U]);
  const pid = (
    await db.query(
      `insert into public.products (name, slug, price, stock, images, variants)
       values ('Verre trempé test', 'verre-trempe-test', 500, 10, '{/photos/x.webp}', '{"price_from": true}'::jsonb) returning id`,
    )
  ).rows[0].id;
  const customer = JSON.stringify({ name: "Client Prix", phone: "66113344", zone_id: "bamako-commune-1", city: "Kalaban", address: "Rue 4" });
  const items = (id) => `'[{"product_id":"${id}","qty":1}]'::jsonb`;
  const direct = (id) => as("authenticated", U, `select * from public.place_order('${customer}'::jsonb, ${items(id)}, 'pickup', 'cod')`);
  const once = (k, id) => as("authenticated", U, `select * from public.place_order_once('${k}', '${customer}'::jsonb, ${items(id)}, 'pickup', 'cod')`);
  const stock = async () => (await db.query("select stock from public.products where id = $1", [pid])).rows[0].stock;

  // Refusé par tout chemin, stock intact
  await assert.rejects(direct(pid), /price_on_request/);
  await assert.rejects(once("11111111-3333-4033-8033-000000000001", pid), /price_on_request/);
  assert.equal(await stock(), 10, "stock intact");
  // Panier mêlé : la commande entière est refusée (rien de réservé)
  const other = (await db.query("insert into public.products (name, slug, price, stock, images) values ('Coque test', 'coque-test-33', 1000, 5, '{/photos/x.webp}') returning id")).rows[0].id;
  await assert.rejects(
    as("authenticated", U, `select * from public.place_order('${customer}'::jsonb, '[{"product_id":"${other}","qty":1},{"product_id":"${pid}","qty":1}]'::jsonb, 'pickup', 'cod')`),
    /price_on_request/,
  );
  assert.equal((await db.query("select stock from public.products where id = $1", [other])).rows[0].stock, 5, "autre produit intact");
  // Clé absente, false ou texte : commande normale
  await db.query(`update public.products set variants = '{"price_from": "true"}'::jsonb where id = $1`, [pid]);
  assert.ok((await direct(pid)).rows[0].order_id, "texte « true » : pas un prix à partir de");
  await db.query(`update public.products set variants = '{"price_from": false}'::jsonb where id = $1`, [pid]);
  assert.ok((await once("11111111-3333-4033-8033-000000000002", pid)).rows[0].order_id);
  assert.equal(await stock(), 8);

  // Le gérant règle les deux clés depuis l'admin (variants, droits existants) ; un client, non
  await asJwt(MANAGER, "gerant27@test", `update public.products set variants = '{"price_from": true, "option_label": "Modèle compatible", "storage": [{"label": "Galaxy A17", "price": 500}]}'::jsonb where id = '${pid}'`);
  const v = (await db.query("select variants from public.products where id = $1", [pid])).rows[0].variants;
  assert.deepEqual([v.price_from, v.option_label], [true, "Modèle compatible"]);
  await as("authenticated", U, `update public.products set variants = '{}'::jsonb where id = '${pid}'`);
  assert.equal((await db.query("select variants -> 'price_from' as f from public.products where id = $1", [pid])).rows[0].f, true, "client sans effet (RLS)");
  await assert.rejects(as("authenticated", U, "select public.orders_price_from_guard()"), /permission denied|trigger functions/);
  console.log("prix « à partir de » : refusé par tout chemin (panier mêlé compris), stock intact, clé réglable par l'admin seulement : OK");

  await db.query(`update public.products set variants = '{"price_from": true}'::jsonb where id = $1`, [pid]);
  await load();
  await assert.rejects(direct(pid), /price_on_request/);
  console.log("migration 33 rejouable : OK");
  console.log("TESTS PRIX À PARTIR DE : OK");
}

// =============================================================================
// Catalogue de la fiche client : nouvelle installation (seed.sql) et import
// dans une base existante (import-fiche-client.sql)
// =============================================================================
{
  const importSql = readFileSync(new URL("../import-fiche-client.sql", import.meta.url), "utf8");
  const fresh = async () => {
    const d = new PGlite();
    await d.exec(supabaseMock);
    return d;
  };
  const n = async (d, q, params = []) => Number((await d.query(q, params)).rows[0].n);
  const one = async (d, q, params = []) => (await d.query(q, params)).rows[0];
  const asRole = async (d, role, q) => {
    await d.exec(`set role ${role}`);
    try {
      return await d.query(q);
    } finally {
      await d.exec("reset role");
    }
  };

  // --- A. Nouvelle installation : all-in-one.sql complet, rejoué ---------------------------
  const neuf = await fresh();
  await neuf.exec(sql);
  await neuf.exec(sql);
  assert.equal(await n(neuf, "select count(*) as n from public.products"), 35, "35 produits");
  assert.equal(await n(neuf, "select count(*) as n from public.products where is_active"), 30, "30 en vente");
  assert.equal(await n(neuf, "select count(*) as n from public.categories"), 7, "7 catégories");
  assert.deepEqual((await neuf.query("select slug from public.categories where not is_active order by slug")).rows.map((r) => r.slug), [], "toutes les catégories visibles");
  assert.deepEqual(
    (await neuf.query("select slug from public.products where not is_active order by slug")).rows.map((r) => r.slug),
    ["casque-anc-ep07", "casque-bluetooth-anc-yesido", "ecouteurs-hepu-h639", "ecouteurs-hepu-hp-685", "tablette-ecriture-lcd-rose"],
    "5 masqués : 2 retirés et 3 brouillons",
  );
  const a07 = await one(neuf, "select price, stock, specs from public.products where slug = 'samsung-galaxy-a07-128go'");
  assert.deepEqual([Number(a07.price), a07.stock, a07.specs.length], [75000, 4, 14]);
  assert.equal(await n(neuf, "select count(*) as n from public.products where slug = 'tecno-pop-20' and jsonb_array_length(specs) = 12"), 1);
  assert.equal(
    await n(
      neuf,
      "select count(*) as n from public.products where jsonb_array_length(specs) > 0 and slug not in ('samsung-galaxy-a07-128go', 'samsung-galaxy-a07-64go', 'tecno-pop-20', 'ecouteurs-conduction-air-yesido', 'mini-batterie-porte-cles', 'casque-anc-ep07', 'montre-connectee-yesido-io22')",
    ),
    0,
    "aucune caractéristique ajoutée ailleurs",
  );
  const coque = (await one(neuf, "select variants from public.products where slug = 'coques-tecno'")).variants;
  assert.deepEqual([coque.option_label, coque.storage.length, coque.colors.length], ["Modèle compatible", 5, 4]);
  assert.equal(await n(neuf, "select count(*) as n from public.products where variants -> 'price_from' = 'true'::jsonb"), 6, "6 prix « à partir de »");
  assert.equal(await n(neuf, "select count(*) as n from public.products where slug like 'smartphone-%'"), 0, "anciens exemples génériques absents");
  // Le public ne voit ni les produits masqués ni les catégories masquées (RLS)
  assert.equal(Number((await asRole(neuf, "anon", "select count(*) as n from public.products")).rows[0].n), 30);
  assert.equal(Number((await asRole(neuf, "anon", "select count(*) as n from public.categories")).rows[0].n), 7);
  // Montre et loupe : en vente, prix sur demande (ni prix ni stock inventés)
  assert.deepEqual(
    (await neuf.query("select slug, price::int as price, stock from public.products where variants -> 'price_on_request' = 'true'::jsonb order by slug")).rows.map((r) => [r.slug, r.price, r.stock]),
    [["loupe-ecran", 0, 0], ["montre-connectee-yesido-io22", 0, 0], ["tablette-ecriture-lcd-rose", 0, 0]],
  );
  console.log("nouvelle installation : 35 produits (30 en vente, 5 masqués), 7 catégories visibles, options, prix « à partir de » et sur demande, rejouable : OK");

  // --- B. Base existante : migrations + ancien catalogue + une commande, puis import ----------
  const base = await fresh();
  await base.exec(migrationsSql);
  await base.exec(historique);
  const U = "00000000-0000-0000-0000-00000000f1c1";
  await base.query("insert into auth.users (id, email, email_confirmed_at) values ($1, 'fiche@test', now())", [U]);
  await base.exec(`select set_config('test.uid', '${U}', false)`);
  const customer = JSON.stringify({ name: "Client Fiche", phone: "66114455", zone_id: "bamako-commune-1", city: "Bamako", address: "Rue 5" });
  const orderOf = (items) => base.query(`select * from public.place_order('${customer}'::jsonb, '${JSON.stringify(items)}'::jsonb, 'pickup', 'cod')`);
  const idOf = async (slug) => (await one(base, "select id from public.products where slug = $1", [slug]))?.id;
  await orderOf([{ product_id: await idOf("smartphone-samsung"), qty: 1 }]);
  // Saisies du commerçant à garder : photo et mise en avant, promo encore valable
  await base.query(
    "update public.products set images = '{https://x.supabase.co/storage/v1/object/public/catalog/station.webp}', is_featured = false where slug = 'station-charge-sans-fil-3-en-1'",
  );
  await base.query("update public.products set promo_price = 9000 where slug = 'casque-bluetooth-super-bass'");
  await base.query("update public.products set promo_price = 12000 where slug = 'ecouteurs-sans-fil'");
  const whatsappBefore = (await one(base, "select value ->> 'whatsapp' as w from public.settings where key = 'store'")).w;

  await base.exec(importSql);
  assert.equal(await idOf("smartphone-tecno"), undefined, "exemple jamais commandé : supprimé");
  assert.equal((await one(base, "select is_active from public.products where slug = 'smartphone-samsung'")).is_active, false, "exemple commandé : masqué, pas supprimé");
  assert.equal(await n(base, "select count(*) as n from public.products"), 36, "10 anciens gardés + 23 nouveaux + 3 brouillons masqués");
  assert.equal(await n(base, "select count(*) as n from public.products where is_active"), 30);
  const cats = (await base.query("select slug, position, is_active, description from public.categories order by position, slug")).rows;
  assert.deepEqual(
    cats.map((c) => [c.slug, c.is_active]),
    [
      ["smartphones", true],
      ["telephones-touches", true],
      ["ecouteurs-casques", true],
      ["montres", true],
      ["accessoires", true],
      ["protections", true],
      ["gadgets", true],
    ],
    "nouvelle catégorie après Smartphones, toutes visibles (montre et loupe en vente)",
  );
  assert.equal(cats.find((c) => c.slug === "accessoires").description, "Chargeurs, câbles, batteries externes et stations de charge.");
  const station = await one(base, "select price, stock, images, is_featured, variants from public.products where slug = 'station-charge-sans-fil-3-en-1'");
  assert.deepEqual([Number(station.price), station.stock, station.variants.colors.length], [17500, 3, 2]);
  assert.deepEqual([station.images[0].startsWith("https://"), station.is_featured], [true, false], "photo et mise en avant du commerçant gardées");
  // Version 3 : visuels de fournisseurs à la place d'un dessin provisoire ou d'une ancienne photo d'exemple
  const cond = await one(base, "select images, brand from public.products where slug = 'ecouteurs-conduction-air-yesido'");
  assert.deepEqual([cond.images[0], cond.brand], ["/photos/fournisseurs/ecouteurs-conduction-air-blanc.webp", ""], "ancienne photo noire remplacée, marque retirée");
  assert.equal((await one(base, "select images from public.products where slug = 'tecno-pop-20'")).images[0], "/photos/fournisseurs/tecno-pop-20-noir.webp");
  // Version 4 : visuels officiels (CREDITS-IMAGES.md), même règle
  assert.equal((await one(base, "select images from public.products where slug = 'samsung-galaxy-a17'")).images[0], "/photos/officielles/samsung-galaxy-a17-noir.webp");
  assert.equal(station.images.length, 1, "photo de l'admin jamais remplacée");
  const sb = await one(base, "select price, promo_price, stock, tag, free_delivery from public.products where slug = 'casque-bluetooth-super-bass'");
  assert.deepEqual([Number(sb.price), Number(sb.promo_price), sb.stock, sb.tag, sb.free_delivery], [10000, 9000, 10, "Promo", true]);
  const sf = await one(base, "select price, promo_price, variants from public.products where slug = 'ecouteurs-sans-fil'");
  assert.deepEqual([Number(sf.price), sf.promo_price, sf.variants.price_from], [3000, null, true], "promo devenue plus chère que le prix : retirée");
  assert.equal((await one(base, "select variants from public.products where slug = 'mini-batterie-porte-cles'")).variants.colors, undefined, "couleur selon arrivage");
  const montre = await one(base, "select is_active, variants from public.products where slug = 'montre-connectee-yesido-io22'");
  assert.deepEqual([montre.is_active, montre.variants.price_on_request], [true, true], "montre en vente, prix sur demande");
  const mv = await one(base, "select reason, note, delta from public.stock_movements where product_name = 'Station de charge sans fil 3 en 1' order by id desc limit 1");
  assert.deepEqual([mv.reason, mv.note, mv.delta], ["ajustement", "Fiche client du 30/11/2026", -2], "stock inscrit dans l'historique");
  assert.equal((await one(base, "select value ->> 'whatsapp' as w from public.settings where key = 'store'")).w, whatsappBefore, "WhatsApp inchangé");
  console.log(
    "import : upsert par slug, exemple commandé masqué et non commandé supprimé, catégories vidées masquées, photo / promo / mise en avant du commerçant gardées, historique du stock : OK",
  );

  // Commandes après l'import : coque avec son modèle, verre trempé refusé (prix selon le modèle)
  const coqueId = await idOf("coques-samsung");
  assert.ok((await orderOf([{ product_id: coqueId, qty: 1, storage: "Galaxy A17" }])).rows[0].order_id);
  await assert.rejects(orderOf([{ product_id: coqueId, qty: 1 }]), /invalid_variant/, "modèle obligatoire");
  await assert.rejects(orderOf([{ product_id: await idOf("verre-trempe"), qty: 1 }]), /price_on_request/);

  // Rejouable : un second passage ne touche plus rien (stock vendu entre-temps gardé)
  await base.query("update public.products set stock = 3, price = 99000 where slug = 'samsung-galaxy-a17'");
  const before = await n(base, "select count(*) as n from public.stock_movements");
  await base.exec(importSql);
  await base.exec(migrationsSql);
  const a17 = await one(base, "select stock, price from public.products where slug = 'samsung-galaxy-a17'");
  assert.deepEqual([a17.stock, Number(a17.price)], [3, 99000], "saisie après import jamais écrasée");
  assert.equal(await n(base, "select count(*) as n from public.stock_movements"), before);
  assert.equal(await n(base, "select count(*) as n from public.products"), 36);
  console.log("import rejouable : second passage sans effet : OK");

  // Base pas à jour (sans la migration 33) : import refusé, rien d'appliqué
  const ancienne = await fresh();
  await ancienne.exec(migrationsSql);
  await ancienne.exec(historique);
  await ancienne.exec("drop trigger orders_price_from_guard on public.orders; drop function public.orders_price_from_guard()");
  await assert.rejects(ancienne.exec(importSql), /Base pas à jour/);
  await ancienne.exec("rollback"); // comme le SQL Editor : la transaction échouée est annulée
  assert.equal(await n(ancienne, "select count(*) as n from public.products"), 11, "rien d'appliqué");
  console.log("import sur une base sans la migration 33 : refusé : OK");
  console.log("TESTS CATALOGUE DE LA FICHE CLIENT : OK");
}

// =============================================================================
// Migration 34 : infos de la boutique d'après la fiche du client
// =============================================================================
{
  const setting = async (key) => (await db.query("select value from public.settings where key = $1", [key])).rows[0].value;
  const cod = (v) => v.methods.find((m) => m.id === "cod");
  let store = await setting("store");
  assert.deepEqual(store.legal, { form: "Entreprise individuelle", rccm: "MA.kti.2025.A421", nif: "025054653L" });
  assert.deepEqual(store.address, { street: "Marché de N'Tabacoro", district: "N'Tabacoro", city: "Bamako" });
  // Horaires de la migration 34, complétés par la migration 36 (dimanche)
  assert.deepEqual(store.hours, [{ days: "Lundi – Samedi", time: "Toujours ouvert" }, { days: "Dimanche", time: "9 h – 20 h" }]);
  // Non fournis ou non confirmés par le client : inchangés
  assert.equal(store.whatsapp, "22363515582", "WhatsApp inchangé");
  assert.deepEqual(store.phones, ["+223 63 51 55 82", "+223 74 05 86 18"], "téléphones inchangés");
  let payment = await setting("payment");
  assert.match(cod(payment).instructions, /À Bamako seulement : en région, paiement par Orange Money/);
  assert.equal(payment.methods[0].id, "cod", "ordre des modes de paiement gardé");
  assert.equal(payment.methods.filter((m) => m.enabled).length, 1, "aucun mode de paiement activé en plus");
  // Seuil de livraison offerte : retiré par la migration 36, puis remis par le catalogue historique
  console.log("mentions légales, adresse, horaires et texte du paiement à la livraison posés ; WhatsApp, téléphones et paiements inchangés : OK");

  // Saisies du commerçant dans l'admin : jamais écrasées en rejouant
  await db.query(
    `update public.settings set value = value || '{"legal": {"form": "SARL", "rccm": "R-1", "nif": "N-1"}, "hours": [{"days": "Lundi – Samedi", "time": "8 h – 20 h"}]}'::jsonb
       || jsonb_build_object('address', value -> 'address' || '{"street": "Rue 12, porte 4"}'::jsonb) where key = 'store'`,
  );
  await db.query(
    `update public.settings set value = jsonb_set(value, '{methods,0,instructions}', '"Payez au livreur."') where key = 'payment'`,
  );
  await load();
  store = await setting("store");
  assert.deepEqual([store.legal.form, store.legal.rccm, store.address.street, store.hours[0].days], ["SARL", "R-1", "Rue 12, porte 4", "Lundi – Samedi"]);
  assert.equal(cod(await setting("payment")).instructions, "Payez au livreur.");
  console.log("migration 34 rejouable sans écraser les saisies de l'admin : OK");
  console.log("TESTS INFOS DE LA BOUTIQUE : OK");
}

// =============================================================================
// Migration 35 : suspension avec une date de fin lisible par Supabase Auth
// =============================================================================
{
  const C = "00000000-0000-0000-0000-0000000035c1";
  const OLD = "00000000-0000-0000-0000-0000000035c2";
  await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, 'suspendu35@test', now()), ($2, 'ancien35@test', now())", [C, OLD]);
  // Fin du ban : finie, environ 100 ans plus tard (comme un ban Supabase de 876 000 heures)
  const ban = async (id) =>
    (
      await db.query(
        `select banned_until is null as vide, banned_until = 'infinity' as infini,
                banned_until > now() + interval '99 years' and banned_until < now() + interval '101 years' as cent_ans
         from auth.users where id = $1`,
        [id],
      )
    ).rows[0];

  await asJwt(MANAGER, "gerant27@test", `select public.admin_set_customer_suspended('${C}', true, 'Test 35')`);
  assert.deepEqual(await ban(C), { vide: false, infini: false, cent_ans: true }, "date finie, plus jamais 'infinity'");
  assert.ok((await db.query("select suspended_at from public.profiles where id = $1", [C])).rows[0].suspended_at, "profil marqué suspendu");
  // Droits inchangés : vendeur, client et visiteur refusés ; la fonction de date reste interne
  await assert.rejects(asJwt(SELLER, "vendeur27@test", `select public.admin_set_customer_suspended('${C}', false)`), /forbidden|permission denied/);
  await assert.rejects(as("authenticated", OLD, `select public.admin_set_customer_suspended('${C}', false)`), /forbidden|permission denied/);
  await assert.rejects(as("anon", "", `select public.admin_set_customer_suspended('${C}', false)`), /permission denied/);
  await assert.rejects(as("authenticated", OLD, "select public.customer_ban_until()"), /permission denied/);
  assert.equal((await ban(C)).cent_ans, true, "toujours suspendu après les refus");
  await assert.rejects(asJwt(MANAGER, "gerant27@test", `select public.admin_set_customer_suspended('${SELLER}', true)`), /not_a_customer/);

  // Compte suspendu avant la migration 35 ('infinity') : converti en rejouant, toujours refusé
  await db.query("update auth.users set banned_until = 'infinity' where id = $1", [OLD]);
  await load();
  assert.deepEqual(await ban(OLD), { vide: false, infini: false, cent_ans: true }, "ancienne valeur convertie, compte toujours bloqué");
  assert.equal(await count("select count(*) as n from auth.users where banned_until = 'infinity'"), 0);
  assert.equal((await ban(C)).cent_ans, true, "rejouer ne lève aucune suspension");

  // Réactivation : ban levé
  await asJwt(MANAGER, "gerant27@test", `select public.admin_set_customer_suspended('${C}', false)`);
  assert.equal((await ban(C)).vide, true);
  console.log("suspension : fin du ban dans 100 ans (lisible par Supabase Auth), anciens 'infinity' convertis et toujours refusés, droits inchangés, réactivation : OK");
  console.log("TESTS SUSPENSION LISIBLE : OK");
}

// =============================================================================
// Migration 36 et import version 2 : réponses de suivi du client
// =============================================================================
{
  const importSql = readFileSync(new URL("../import-fiche-client.sql", import.meta.url), "utf8");
  const d = new PGlite();
  await d.exec(supabaseMock);
  await d.exec(sql);
  const one = async (q, params = []) => (await d.query(q, params)).rows[0];
  const n = async (q) => Number((await d.query(q)).rows[0].n);
  const setting = async (key) => (await one("select value from public.settings where key = $1", [key])).value;

  // Livraison jamais offerte, aucun montant
  assert.equal(await n("select count(*) as n from public.delivery_zones where fee <> 0"), 0, "frais d'exemple à 0");
  assert.equal((await setting("delivery")).free_from, null, "plus de seuil de livraison offerte");
  assert.equal(await n("select count(*) as n from public.products where free_delivery"), 0, "aucun produit à livraison offerte");
  // Boutique
  const store = await setting("store");
  assert.deepEqual(store.hours, [{ days: "Lundi – Samedi", time: "Toujours ouvert" }, { days: "Dimanche", time: "9 h – 20 h" }]);
  // Migration 38 : page Facebook de la boutique (posée sur un lien vide), pas d'Instagram
  assert.deepEqual([store.social.facebook, store.social.tiktok, store.social.instagram ?? ""], ["https://www.facebook.com/profile.php?id=100064137578438", "https://www.tiktok.com/@mobile__empire", ""]);
  assert.equal(store.email, "diarraousmane719@gmail.com");
  await d.query(`update public.settings set value = jsonb_set(value, '{social,facebook}', '"https://www.facebook.com/autre-page"') where key = 'store'`);
  await d.exec(sql);
  assert.equal((await setting("store")).social.facebook, "https://www.facebook.com/autre-page", "lien saisi dans l'admin gardé");
  assert.deepEqual([store.map_url, store.map_position], ["https://maps.apple/p/DQN2v3ADe0Yw55", "12.558590, -7.854281"]);
  assert.equal(store.whatsapp, "22363515582", "WhatsApp : 63 51 55 82");
  const methods = (await setting("payment")).methods;
  assert.equal(methods.filter((m) => /00 00 00/.test(m.account)).length, 0, "plus aucun numéro d'exemple");
  assert.match(methods.find((m) => m.id === "orange_money").instructions, /après le dépôt du colis/);
  assert.equal(methods.filter((m) => m.enabled).map((m) => m.id).join(), "cod", "aucun mode activé en plus");
  console.log("livraison sans montant ni gratuité, horaires du dimanche, page Facebook de la boutique (rejouable, sans écraser l'admin), itinéraire Apple Plans, plus de numéro d'exemple : OK");

  // Paiement à la livraison refusé en région (réponse claire), accepté à Bamako et au retrait
  const U = "00000000-0000-0000-0000-0000000036c1";
  await d.query("insert into auth.users (id, email, email_confirmed_at) values ($1, 'region36@test', now())", [U]);
  await d.exec(`select set_config('test.uid', '${U}', false)`);
  const pid = (await one("select id from public.products where slug = 'casque-p47'")).id;
  const order = (zone, delivery = "home") =>
    d.query("select * from public.place_order($1::jsonb, $2::jsonb, $3, 'cod')", [
      JSON.stringify({ name: "Client Région", phone: "66115566", zone_id: zone, city: "Kayes", address: "Rue 7" }),
      JSON.stringify([{ product_id: pid, qty: 1, color: "Noir" }]),
      delivery,
    ]);
  const stock = async () => (await one("select stock from public.products where id = $1", [pid])).stock;
  const before = await stock();
  await assert.rejects(order("kayes"), /cod_not_in_region/);
  await assert.rejects(order("mopti"), /cod_not_in_region/);
  assert.equal(await stock(), before, "stock intact");
  const ok = (await order("bamako-commune-4")).rows[0];
  assert.equal(Number((await one("select delivery_fee from public.orders where id = $1", [ok.order_id])).delivery_fee), 0, "aucun frais facturé");
  assert.ok((await order("kayes", "pickup")).rows[0].order_id, "retrait au magasin : paiement sur place accepté");
  await assert.rejects(d.query("select public.orders_cod_region_guard()"), /trigger functions/);
  console.log("paiement à la livraison : refusé en région (stock intact), accepté à Bamako sans frais et au retrait : OK");

  // Saisies du commerçant jamais écrasées en rejouant
  await d.query("update public.delivery_zones set fee = 2500 where id = 'bamako-commune-1'");
  await d.query(`update public.settings set value = value || '{"map_url": "https://maps.app.goo.gl/abc", "hours": [{"days": "Tous les jours", "time": "8 h – 22 h"}]}'::jsonb where key = 'store'`);
  await d.query("update public.settings set value = jsonb_set(value, '{free_from}', '50000') where key = 'delivery'");
  await d.exec(sql);
  assert.equal(Number((await one("select fee from public.delivery_zones where id = 'bamako-commune-1'")).fee), 2500);
  assert.equal((await setting("store")).map_url, "https://maps.app.goo.gl/abc");
  assert.equal((await setting("store")).hours[0].time, "8 h – 22 h");
  assert.equal((await setting("delivery")).free_from, 50000);
  console.log("migration 36 rejouable sans écraser les saisies de l'admin : OK");

  // Import : une base importée en version 1 reçoit les ajouts de la version 2, sans toucher au stock
  const b = new PGlite();
  await b.exec(supabaseMock);
  await b.exec(migrationsSql);
  await b.exec(historique);
  await b.exec(importSql);
  const marker = async () => (await b.query("select value from public.settings where key = 'import_fiche_client'")).rows[0].value;
  assert.equal((await marker()).version, 6);
  const hl = async (slug) => (await b.query("select highlights, stock from public.products where slug = $1", [slug])).rows[0];
  assert.ok((await hl("casque-p47")).highlights.includes("Garantie et retour : 24 h"), "accessoire : garantie 24 h");
  assert.ok(!(await hl("samsung-galaxy-a17")).highlights.includes("Garantie et retour : 24 h"), "smartphone neuf : non");
  // Simule une base importée avant la version 2 : montre et loupe masquées avec leur ancien prix
  await b.query("update public.settings set value = value - 'version' where key = 'import_fiche_client'");
  await b.query("update public.products set highlights = array_remove(highlights, 'Garantie et retour : 24 h'), stock = 1 where slug = 'casque-p47'");
  await b.query("update public.products set is_active = false, variants = '{}'::jsonb, price = 25000, stock = 8 where slug = 'montre-connectee-yesido-io22'");
  await b.query("update public.categories set is_active = false where slug = 'montres'");
  await b.exec(importSql);
  const m2 = (await b.query("select is_active, variants, price::int as price, stock from public.products where slug = 'montre-connectee-yesido-io22'")).rows[0];
  assert.deepEqual([m2.is_active, m2.variants.price_on_request, m2.price, m2.stock], [true, true, 25000, 8], "réaffichée en prix sur demande, valeurs en base gardées");
  assert.equal((await b.query("select is_active from public.categories where slug = 'montres'")).rows[0].is_active, true, "catégorie réaffichée");
  // Migration 37 : l'ancien prix resté en base ne permet pas de commander en ligne
  const U2 = "00000000-0000-0000-0000-0000000037c1";
  await b.query("insert into auth.users (id, email, email_confirmed_at) values ($1, 'demande37@test', now())", [U2]);
  await b.exec(`select set_config('test.uid', '${U2}', false)`);
  const mid = (await b.query("select id from public.products where slug = 'montre-connectee-yesido-io22'")).rows[0].id;
  await assert.rejects(
    b.query("select * from public.place_order($1::jsonb, $2::jsonb, 'pickup', 'cod')", [
      JSON.stringify({ name: "Client Demande", phone: "66117788", zone_id: "bamako-commune-1", city: "Bamako", address: "Rue 9" }),
      JSON.stringify([{ product_id: mid, qty: 1 }]),
    ]),
    /price_on_request/,
  );
  const p47 = await hl("casque-p47");
  assert.deepEqual([p47.highlights.filter((h) => h === "Garantie et retour : 24 h").length, p47.stock], [1, 1], "ajout ciblé, stock vendu gardé");
  assert.equal((await marker()).version, 6);
  await b.exec(importSql);
  assert.equal((await hl("casque-p47")).highlights.filter((h) => h === "Garantie et retour : 24 h").length, 1, "pas de doublon");
  console.log("import : version 1 → 2 par ajouts ciblés (stock gardé, montre réaffichée en prix sur demande, refusée en ligne), rejouable sans doublon : OK");
  // Version 5 : images illustratives, seulement à la place d'un dessin provisoire
  await b.query("update public.settings set value = jsonb_set(value, '{version}', '4') where key = 'import_fiche_client'");
  await b.query("update public.products set images = array['/photos/provisoire/protections.svg'], image_bg = null where slug = 'verre-trempe'");
  await b.query("update public.products set images = array['https://exemple.supabase.co/storage/v1/object/public/catalog/vraie.webp'], image_bg = '#eeeeee' where slug = 'ecouteurs-sans-fil'");
  await b.exec(importSql);
  const im = async (slug) => (await b.query("select images, image_bg from public.products where slug = $1", [slug])).rows[0];
  assert.deepEqual(await im("verre-trempe"), { images: ["/photos/illustratives/verre-trempe.webp"], image_bg: "#a6bbc2" }, "dessin remplacé");
  assert.deepEqual(await im("ecouteurs-sans-fil"), { images: ["https://exemple.supabase.co/storage/v1/object/public/catalog/vraie.webp"], image_bg: "#eeeeee" }, "photo de l'admin gardée");
  assert.equal((await marker()).version, 6);
  console.log("import : version 4 → 5, images illustratives à la place du dessin provisoire seulement : OK");
  // Version 6 : brouillons masqués créés une fois, jamais modifiés ensuite
  const draft = async () => (await b.query("select slug, is_active, price::int as price, images from public.products where slug in ('ecouteurs-hepu-hp-685', 'ecouteurs-hepu-h639', 'tablette-ecriture-lcd-rose') order by slug")).rows;
  assert.deepEqual((await draft()).map((r) => [r.slug, r.is_active, r.price]), [["ecouteurs-hepu-h639", false, 13500], ["ecouteurs-hepu-hp-685", false, 12500], ["tablette-ecriture-lcd-rose", false, 0]], "brouillons masqués");
  await b.query("update public.products set price = 14000, images = array['https://exemple.supabase.co/storage/v1/object/public/catalog/h639.webp'], is_active = true where slug = 'ecouteurs-hepu-h639'");
  await b.query("update public.settings set value = jsonb_set(value, '{version}', '5') where key = 'import_fiche_client'");
  await b.exec(importSql);
  const h639 = (await draft()).find((r) => r.slug === "ecouteurs-hepu-h639");
  assert.deepEqual([h639.is_active, h639.price, h639.images[0]], [true, 14000, "https://exemple.supabase.co/storage/v1/object/public/catalog/h639.webp"], "produit publié dans l'admin gardé");
  await b.exec("set role anon");
  try {
    const seen = await b.query("select count(*) as n from public.products where slug in ('ecouteurs-hepu-hp-685', 'tablette-ecriture-lcd-rose')");
    assert.equal(Number(seen.rows[0].n), 0, "brouillons invisibles du public");
  } finally {
    await b.exec("reset role");
  }
  console.log("import : version 6, brouillons masqués créés une fois, invisibles du public, jamais réécrits : OK");
  console.log("TESTS SUIVI DU CLIENT : OK");
}
