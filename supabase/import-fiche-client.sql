-- Généré par scripts/generate-seed.ts depuis data/products.ts : ne pas modifier à la main.
-- =============================================================================
-- IMPORT · Fiche client du 30/11/2026 (reference-client/Mobile_Empire_fiche_a_remplir.pdf)
-- =============================================================================
-- Pour une base DÉJÀ installée (nouvelle installation : seed.sql suffit).
-- Ordre : 1) supabase/all-in-one.sql  2) ce fichier, dans SQL Editor → Run.
-- • Une seule transaction : en cas d'erreur, rien n'est appliqué.
-- • Upsert par slug : un produit existant est mis à jour, sinon créé.
-- • Rejouable : une fois appliqué, un second passage ne modifie rien (marqueur
--   settings « import_fiche_client », avec sa version), pour ne jamais écraser le
--   stock ni un prix changé ensuite dans l'admin. Une base importée dans une
--   version précédente ne reçoit que les ajouts ciblés des versions suivantes.
--   Le stock modifié est inscrit dans l'historique.
-- • Aucun produit commandé n'est supprimé ; les infos de la boutique (WhatsApp,
--   frais de livraison…) ne sont pas touchées par cette partie.

begin;

do $import$
declare
  v_version integer;
begin
  if to_regprocedure('public.orders_price_from_guard()') is null or to_regprocedure('public.orders_cod_region_guard()') is null then
    raise exception 'Base pas à jour : collez d''abord supabase/all-in-one.sql (migrations 33 à 36), puis ce fichier.';
  end if;
  v_version := case
    when not exists (select 1 from public.settings where key = 'import_fiche_client') then 0
    else coalesce((select (value ->> 'version')::integer from public.settings where key = 'import_fiche_client'), 1)
  end;
  if v_version >= 6 then
    raise notice 'Fiche client déjà importée (%) : rien n''a été modifié.', (select value ->> 'applied_at' from public.settings where key = 'import_fiche_client');
    return;
  end if;

  -- Historique du stock : motif des ajustements
  perform set_config('app.stock_note', 'Fiche client du 30/11/2026', true);

  -- Version 1 : import complet de la fiche (base jamais importée)
  if v_version < 1 then
    -- Catégories qui avaient des produits en vente avant l'import
    create temp table import_categories_avant on commit drop as
      select distinct category_id from public.products where is_active and category_id is not null;

    -- 1. Catégories : nouvelles insérées après leur voisine ; descriptions d'exemple mises à jour
    if not exists (select 1 from public.categories where slug = 'telephones-touches') then
      update public.categories set position = position + 1 where position > coalesce((select position from public.categories where slug = 'smartphones'), -1);
      insert into public.categories (name, slug, description, image, position, is_active)
      values ('Téléphones à touches', 'telephones-touches', 'Téléphones à touches Itel et Tecno.', '/photos/provisoire/telephones-touches.svg', coalesce((select position from public.categories where slug = 'smartphones'), -1) + 1, true);
    end if;
    update public.categories set description = 'Chargeurs, câbles, batteries externes et stations de charge.' where slug = 'accessoires' and description = 'Chargeurs, chargeurs sans fil et câbles.';
    update public.categories set description = 'Coques Samsung et Tecno, verres trempés.' where slug = 'protections' and description = 'Coques et protections d''écran.';

    -- 2. Produits en vente : upsert par slug. Données de la fiche remplacées (nom, prix, stock,
    --    couleurs, options, points forts, caractéristiques, catégorie) ; photos, fond, pastille,
    --    livraison offerte, mise en avant et « Nouveau » gardés s'ils existent déjà.
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Samsung Galaxy A07 128 Go', 'samsung-galaxy-a07-128go', 'Samsung Galaxy A07 neuf, 128 Go de stockage et 4 Go de RAM. Couleur selon arrivage. Garantie 1 mois.', (select id from public.categories where slug = 'smartphones'), 'Samsung', 75000, null, 4, 'neuf', null, null, false, true, true, null, false, '#ffffff', array['/photos/fournisseurs/samsung-galaxy-a07-noir.webp', '/photos/fournisseurs/samsung-galaxy-a07-vert.webp']::text[], '{}'::jsonb, array['128 Go de stockage, 4 Go de RAM', 'Couleur selon arrivage', 'Garantie 1 mois']::text[], '[["Écran","6,7 pouces"],["Appareil photo arrière","50 MP (principal) et 2 MP (secondaire)"],["Caméra frontale","8 MP"],["Vidéo","Full HD 1080p"],["Batterie","5 000 mAh, non amovible"],["Recharge","USB Type-C"],["Processeur","MediaTek Helio G99, octa-core, gravure 6 nm"],["Processeur graphique","Mali-G57 MC2"],["Wi-Fi","2,4 GHz et 5 GHz"],["Bluetooth","5.3"],["GPS","Oui"],["Prise écouteurs","Jack 3,5 mm"],["Lecteur d''empreinte","Oui"],["Double SIM","Oui"]]'::jsonb, now() + interval '0 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Samsung Galaxy A07 64 Go', 'samsung-galaxy-a07-64go', 'Samsung Galaxy A07 neuf, 64 Go de stockage et 3 Go de RAM, en noir ou en gris. Garantie 1 mois.', (select id from public.categories where slug = 'smartphones'), 'Samsung', 62500, null, 2, 'neuf', null, null, false, false, true, null, false, '#ffffff', array['/photos/fournisseurs/samsung-galaxy-a07-noir.webp']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"},{"name":"Gris","hex":"#8e8e93"}]}'::jsonb, array['64 Go de stockage, 3 Go de RAM', 'Noir ou gris', 'Garantie 1 mois']::text[], '[["Écran","6,7 pouces"],["Appareil photo arrière","50 MP (principal) et 2 MP (secondaire)"],["Caméra frontale","8 MP"],["Vidéo","Full HD 1080p"],["Batterie","5 000 mAh, non amovible"],["Recharge","USB Type-C"],["Processeur","MediaTek Helio G99, octa-core, gravure 6 nm"],["Processeur graphique","Mali-G57 MC2"],["Wi-Fi","2,4 GHz et 5 GHz"],["Bluetooth","5.3"],["GPS","Oui"],["Prise écouteurs","Jack 3,5 mm"],["Lecteur d''empreinte","Oui"],["Double SIM","Oui"]]'::jsonb, now() + interval '1 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Samsung Galaxy A17', 'samsung-galaxy-a17', 'Samsung Galaxy A17 neuf, 128 Go de stockage et 4 Go de RAM. Couleur selon arrivage. Garantie 1 mois.', (select id from public.categories where slug = 'smartphones'), 'Samsung', 95000, null, 5, 'neuf', null, null, false, true, true, null, false, '#ffffff', array['/photos/officielles/samsung-galaxy-a17-noir.webp', '/photos/officielles/samsung-galaxy-a17-noir-dos.webp', '/photos/officielles/samsung-galaxy-a17-noir-profil.webp']::text[], '{}'::jsonb, array['128 Go de stockage, 4 Go de RAM', 'Couleur selon arrivage', 'Garantie 1 mois']::text[], '[]'::jsonb, now() + interval '2 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Samsung Galaxy A16', 'samsung-galaxy-a16', 'Samsung Galaxy A16 neuf, 128 Go de stockage et 4 Go de RAM. Couleur selon arrivage. Vendu sans garantie.', (select id from public.categories where slug = 'smartphones'), 'Samsung', 80000, null, 6, 'neuf', null, null, false, false, true, null, false, '#ffffff', array['/photos/officielles/samsung-galaxy-a16-noir.webp', '/photos/officielles/samsung-galaxy-a16-gris.webp']::text[], '{}'::jsonb, array['128 Go de stockage, 4 Go de RAM', 'Couleur selon arrivage', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '3 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Samsung Galaxy Z Fold 8', 'samsung-galaxy-z-fold-8', 'Samsung Galaxy Z Fold 8 neuf, 512 Go de stockage et 16 Go de RAM. Couleur selon arrivage. Garantie 3 mois.', (select id from public.categories where slug = 'smartphones'), 'Samsung', 930000, null, 1, 'neuf', null, null, false, true, true, null, false, '#ffffff', array['/photos/fournisseurs/samsung-galaxy-z-fold-8-gris.webp', '/photos/fournisseurs/samsung-galaxy-z-fold-8-profil.webp', '/photos/fournisseurs/samsung-galaxy-z-fold-8-blanc.webp']::text[], '{}'::jsonb, array['512 Go de stockage, 16 Go de RAM', 'Couleur selon arrivage', 'Garantie 3 mois']::text[], '[]'::jsonb, now() + interval '4 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Tecno Pop 20', 'tecno-pop-20', 'Tecno Pop 20 neuf, 64 Go de stockage et 4 Go de RAM, en noir ou en gris. Vendu sans garantie.', (select id from public.categories where slug = 'smartphones'), 'Tecno', 70000, null, 5, 'neuf', null, null, false, true, true, null, false, '#ffffff', array['/photos/fournisseurs/tecno-pop-20-noir.webp']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"},{"name":"Gris","hex":"#8e8e93"}]}'::jsonb, array['64 Go de stockage, 4 Go de RAM', 'Écran 6,75 pouces, 120 Hz', 'Batterie 5 000 mAh', 'Sans garantie']::text[], '[["Écran","6,75 pouces, LCD, 720 × 1600 pixels (HD+), 120 Hz"],["Appareil photo arrière","13 MP, double flash"],["Caméra frontale","8 MP"],["Batterie","5 000 mAh"],["Charge rapide","15 W"],["Port de charge","USB Type-C"],["Processeur","UNISOC T7250, octa-core"],["Processeur graphique","Mali-G57"],["Connexions","Wi-Fi, Bluetooth, GPS, radio FM, OTG"],["Lecteur d''empreinte","Latéral"],["Télécommande infrarouge","Oui"],["Double SIM","Oui"]]'::jsonb, now() + interval '5 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Tecno Spark 40', 'tecno-spark-40', 'Tecno Spark 40 neuf, 128 Go de stockage et 6 Go de RAM. Vendu sans garantie.', (select id from public.categories where slug = 'smartphones'), 'Tecno', 90000, null, 3, 'neuf', null, null, false, true, true, null, false, '#111111', array['/photos/illustratives/tecno-spark-40.webp']::text[], '{"colors":[{"name":"Blanc cassé","hex":"#e9e4d8"},{"name":"Gris","hex":"#8e8e93"}]}'::jsonb, array['128 Go de stockage, 6 Go de RAM', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '6 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Itel T5606', 'itel-t5606', 'Itel T5606 neuf, téléphone à touches, noir. Vendu sans garantie.', (select id from public.categories where slug = 'telephones-touches'), 'Itel', 8000, null, 10, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/telephones-touches.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Téléphone à touches', 'Noir', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '7 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Itel 2167', 'itel-2167', 'Itel 2167 neuf, téléphone à touches, noir. Vendu sans garantie.', (select id from public.categories where slug = 'telephones-touches'), 'Itel', 7500, null, 5, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/telephones-touches.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Téléphone à touches', 'Noir', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '8 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Itel 2160', 'itel-2160', 'Itel 2160 neuf, téléphone à touches, noir. Vendu sans garantie.', (select id from public.categories where slug = 'telephones-touches'), 'Itel', 7000, null, 11, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/telephones-touches.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Téléphone à touches', 'Noir', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '9 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Tecno T302', 'tecno-t302', 'Tecno T302 neuf, téléphone à touches, noir. Vendu sans garantie.', (select id from public.categories where slug = 'telephones-touches'), 'Tecno', 8500, null, 6, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/telephones-touches.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Téléphone à touches', 'Noir', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '10 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Tecno T528', 'tecno-t528', 'Tecno T528 neuf, téléphone à touches, noir. Vendu sans garantie.', (select id from public.categories where slug = 'telephones-touches'), 'Tecno', 10000, null, 2, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/telephones-touches.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Téléphone à touches', 'Noir', 'Sans garantie']::text[], '[]'::jsonb, now() + interval '11 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Casque Bluetooth Super Bass', 'casque-bluetooth-super-bass', 'Casque Bluetooth aux basses renforcées, en noir ou en orange.', (select id from public.categories where slug = 'ecouteurs-casques'), '', 10000, null, 10, 'neuf', null, null, false, true, true, 'Promo', false, '#ffffff', array['/photos/fournisseurs/casque-super-bass-noir-orange.webp']::text[], '{}'::jsonb, array['Bluetooth', 'Super Bass', 'Noir ou orange', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '12 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Casque Bluetooth Hepu', 'casque-bluetooth-hepu', 'Casque Bluetooth Hepu, noir.', (select id from public.categories where slug = 'ecouteurs-casques'), '', 10000, null, 7, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/ecouteurs-casques.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Bluetooth', 'Noir', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '13 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Écouteurs à conduction d''air', 'ecouteurs-conduction-air-yesido', 'Le son sans rien dans l''oreille, dans un format léger.', (select id from public.categories where slug = 'ecouteurs-casques'), '', 4000, null, 15, 'neuf', null, null, true, true, true, null, false, '#ffffff', array['/photos/fournisseurs/ecouteurs-conduction-air-blanc.webp']::text[], '{"colors":[{"name":"Blanc","hex":"#f2f2f0"}]}'::jsonb, array['Hors de l''oreille', 'Bluetooth 5.3', '10 h d''autonomie', 'Garantie et retour : 24 h']::text[], '[["Type","Conduction d''air, hors de l''oreille"],["Connexion","Bluetooth 5.3"],["Autonomie","10 h"]]'::jsonb, now() + interval '14 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Écouteurs sans fil', 'ecouteurs-sans-fil', 'Écouteurs sans fil avec leur boîtier de charge. Demandez-nous les modèles et coloris disponibles.', (select id from public.categories where slug = 'ecouteurs-casques'), '', 3000, null, 20, 'neuf', null, null, false, false, true, null, false, null, array['/photos/illustratives/ecouteurs-sans-fil.webp']::text[], '{"price_from":true}'::jsonb, array['De 3 000 FCFA à 10 000 FCFA selon le modèle', 'Couleur selon arrivage', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '15 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Casque P47', 'casque-p47', 'Casque P47, en noir ou en blanc et rose.', (select id from public.categories where slug = 'ecouteurs-casques'), '', 2500, null, 7, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/ecouteurs-casques.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"},{"name":"Blanc et rose","hex":"#f4d3da"}]}'::jsonb, array['Noir, ou blanc et rose', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '16 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Écouteurs toutes marques', 'ecouteurs-toutes-marques', 'Écouteurs de plusieurs marques. Prix selon le modèle : demandez-nous ceux qui sont disponibles.', (select id from public.categories where slug = 'ecouteurs-casques'), '', 1000, null, 70, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/ecouteurs-casques.svg']::text[], '{"price_from":true}'::jsonb, array['De 1 000 FCFA à 2 000 FCFA selon le modèle', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '17 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Montre connectée Yesido IO22', 'montre-connectee-yesido-io22', 'Une montre connectée légère et moderne : santé, sport et notifications au poignet, jusqu''à 5 jours sans recharge.', (select id from public.categories where slug = 'montres'), 'Yesido', 0, null, 0, 'neuf', null, null, true, false, true, null, false, '#ffffff', array['/photos/montre-yesido-io22-600.webp']::text[], '{"price_on_request":true}'::jsonb, array['Deux bracelets', 'Jusqu''à 5 jours d''autonomie', 'Résistante à l''eau IP67', 'Garantie et retour : 24 h']::text[], '[["Écran","Tactile HD, haute résolution, lisible même en plein soleil"],["Santé","Fréquence cardiaque, sommeil, pas et calories brûlées, entraînement multisports"],["Notifications","Appels, SMS et réseaux sociaux (WhatsApp, Facebook…)"],["Connexion","Bluetooth, compatible iOS et Android"],["Autonomie","Jusqu''à 5 jours d''utilisation, 30 jours en veille"],["Bracelet","Silicone ou métal, deux couleurs"],["Étanchéité","IP67"],["Autres","Contrôle de la musique, rappel de sédentarité, chronomètre et alarmes, localisation du téléphone"]]'::jsonb, now() + interval '18 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Chargeur 45 W pour iPhone', 'chargeur-45w-iphone', 'Chargeur 45 W pour iPhone, blanc.', (select id from public.categories where slug = 'accessoires'), '', 5000, null, 12, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/accessoires.svg']::text[], '{"colors":[{"name":"Blanc","hex":"#f2f2f0"}]}'::jsonb, array['45 W', 'Pour iPhone', 'Blanc', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '19 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Chargeur original Type-C', 'chargeur-original-type-c', 'Chargeur original Type-C, noir.', (select id from public.categories where slug = 'accessoires'), '', 3000, null, 10, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/accessoires.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"}]}'::jsonb, array['Type-C', 'Noir', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '20 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Station de charge sans fil 3 en 1', 'station-charge-sans-fil-3-en-1', 'Rechargez plusieurs appareils au même endroit, montre comprise, sur une seule station. Vérifiez avec nous la compatibilité avec vos appareils.', (select id from public.categories where slug = 'accessoires'), '', 17500, null, 3, 'neuf', null, null, false, true, true, null, false, '#ffffff', array['/photos/fournisseurs/station-charge-3-en-1-noire.webp', '/photos/fournisseurs/station-charge-3-en-1-appareils.webp', '/photos/fournisseurs/station-charge-3-en-1-schema.webp', '/photos/station-charge-3en1-627.webp']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"},{"name":"Gris","hex":"#8e8e93"}]}'::jsonb, array['Charge sans fil', 'Support de montre', '3 en 1', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '21 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Mini batterie porte-clés', 'mini-batterie-porte-cles', 'Une batterie d''appoint qui tient sur votre trousseau de clés, pour Android comme pour iPhone.', (select id from public.categories where slug = 'accessoires'), '', 3500, null, 2, 'neuf', null, null, false, false, true, null, false, '#d9ebf5', array['/photos/batterie-porte-cles-640.webp']::text[], '{}'::jsonb, array['USB-C + Lightning', 'Format porte-clés', 'Couleur selon arrivage', 'Garantie et retour : 24 h']::text[], '[["Connecteurs","USB-C et Lightning intégrés"]]'::jsonb, now() + interval '22 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Chargeurs Hepu, Hoyando et Super', 'chargeurs-hepu-hoyando-super', 'Chargeurs Hepu, Hoyando et Super. Prix selon le modèle : demandez-nous celui qui convient à votre téléphone.', (select id from public.categories where slug = 'accessoires'), '', 500, null, 70, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/accessoires.svg']::text[], '{"price_from":true}'::jsonb, array['De 500 FCFA à 1 500 FCFA selon le modèle', 'Hepu, Hoyando ou Super', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '23 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Câble 3 têtes', 'cable-3-tetes', 'Câble de charge à trois têtes. Prix selon le modèle.', (select id from public.categories where slug = 'accessoires'), '', 500, null, 50, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/accessoires.svg']::text[], '{"price_from":true}'::jsonb, array['De 500 FCFA à 1 000 FCFA selon le modèle', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '24 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Batteries externes Tecno, Itel et Samsung', 'batteries-externes', 'Batteries externes Tecno, Itel et Samsung. Prix selon le modèle : demandez-nous celles qui sont disponibles.', (select id from public.categories where slug = 'accessoires'), '', 1000, null, 20, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/accessoires.svg']::text[], '{"price_from":true}'::jsonb, array['De 1 000 FCFA à 5 000 FCFA selon le modèle', 'Tecno, Itel ou Samsung', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '25 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Coques Samsung Galaxy', 'coques-samsung', 'Coques pour Samsung Galaxy A17, A16, A15, A05 et A06. Choisissez le modèle de votre téléphone.', (select id from public.categories where slug = 'protections'), '', 1000, null, 30, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/protections.svg']::text[], '{"storage":[{"label":"Galaxy A17","price":1000},{"label":"Galaxy A16","price":1000},{"label":"Galaxy A15","price":1000},{"label":"Galaxy A05","price":1000},{"label":"Galaxy A06","price":1000}],"option_label":"Modèle compatible"}'::jsonb, array['Galaxy A17, A16, A15, A05 et A06', 'Couleur selon arrivage', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '26 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Coques Tecno', 'coques-tecno', 'Coques pour Tecno Pop 20, Pop 10, Pop 9, Pop 7 et BG6. Choisissez le modèle de votre téléphone et la couleur.', (select id from public.categories where slug = 'protections'), '', 1000, null, 70, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/protections.svg']::text[], '{"colors":[{"name":"Noir","hex":"#1c1c1e"},{"name":"Gris","hex":"#8e8e93"},{"name":"Orange","hex":"#e8772e"},{"name":"Bleu","hex":"#1f5fbf"}],"storage":[{"label":"Pop 20","price":1000},{"label":"Pop 10","price":1000},{"label":"Pop 9","price":1000},{"label":"Pop 7","price":1000},{"label":"BG6","price":1000}],"option_label":"Modèle compatible"}'::jsonb, array['Pop 20, Pop 10, Pop 9, Pop 7 et BG6', 'Noir, gris, orange ou bleu', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '27 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Verre trempé toutes marques', 'verre-trempe', 'Protection d''écran en verre trempé, pour toutes les marques. Prix selon le modèle de votre téléphone.', (select id from public.categories where slug = 'protections'), '', 500, null, 200, 'neuf', null, null, false, false, true, null, false, '#a6bbc2', array['/photos/illustratives/verre-trempe.webp']::text[], '{"price_from":true}'::jsonb, array['De 500 FCFA à 1 000 FCFA selon le modèle', 'Toutes marques', 'Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '28 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;
    insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
    select 'Loupe d''écran', 'loupe-ecran', 'Loupe d''écran pour smartphone : l''image de votre téléphone en plus grand, pour vos vidéos.', (select id from public.categories where slug = 'gadgets'), '', 0, null, 0, 'neuf', null, null, false, false, true, null, false, null, array['/photos/provisoire/gadgets.svg']::text[], '{"price_on_request":true}'::jsonb, array['Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '29 milliseconds'
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, category_id = excluded.category_id, brand = excluded.brand,
      price = excluded.price, old_price = null, stock = excluded.stock, condition = excluded.condition, grade = excluded.grade,
      battery = excluded.battery, variants = excluded.variants, highlights = excluded.highlights, specs = excluded.specs, is_active = true,
      promo_price = case when products.promo_price < excluded.price then products.promo_price end,
      promo_starts_at = case when products.promo_price < excluded.price then products.promo_starts_at end,
      promo_ends_at = case when products.promo_price < excluded.price then products.promo_ends_at end;

    -- 3. Produits retirés de la vente en attendant le client : masqués, jamais supprimés
    update public.products set is_active = false where slug in ('casque-bluetooth-anc-yesido', 'casque-anc-ep07', 'ecouteurs-hepu-hp-685', 'ecouteurs-hepu-h639', 'tablette-ecriture-lcd-rose') and is_active;

    -- 4. Anciens exemples remplacés : supprimés, sauf s'ils ont déjà été commandés (alors masqués)
    delete from public.products p where p.slug in ('smartphone-samsung', 'smartphone-tecno')
      and not exists (select 1 from public.orders o where o.items @> jsonb_build_array(jsonb_build_object('product_id', p.id::text)));
    update public.products set is_active = false where slug in ('smartphone-samsung', 'smartphone-tecno') and is_active;

    -- 5. Catégories devenues vides : masquées (réaffichables dans Admin → Catégories)
    update public.categories c set is_active = false
    where c.is_active and c.id in (select category_id from import_categories_avant)
      and not exists (select 1 from public.products p where p.category_id = c.id and p.is_active);

  end if;

  -- Version 2 : réponses de suivi (aussi sur une base déjà importée)
  if v_version < 2 then
    -- Toujours en vente (réponse du client) : réaffichés en « prix sur demande », commande sur
    -- WhatsApp ; prix et stock déjà en base gardés (ni affichés ni commandables)
    update public.products set is_active = true, variants = variants || '{"price_on_request": true}'::jsonb
      where slug in ('montre-connectee-yesido-io22', 'loupe-ecran');
    update public.categories c set is_active = true where c.slug in ('montres', 'gadgets')
      and exists (select 1 from public.products p where p.category_id = c.id and p.is_active);

    -- Accessoires (et occasion) : garantie et retour 24 h, ajouté aux points forts s'il manque
    update public.products set highlights = array_append(highlights, 'Garantie et retour : 24 h')
      where slug in ('casque-bluetooth-super-bass', 'casque-bluetooth-hepu', 'ecouteurs-conduction-air-yesido', 'ecouteurs-sans-fil', 'casque-p47', 'ecouteurs-toutes-marques', 'casque-bluetooth-anc-yesido', 'casque-anc-ep07', 'montre-connectee-yesido-io22', 'chargeur-45w-iphone', 'chargeur-original-type-c', 'station-charge-sans-fil-3-en-1', 'mini-batterie-porte-cles', 'chargeurs-hepu-hoyando-super', 'cable-3-tetes', 'batteries-externes', 'coques-samsung', 'coques-tecno', 'verre-trempe', 'loupe-ecran', 'ecouteurs-hepu-hp-685', 'ecouteurs-hepu-h639', 'tablette-ecriture-lcd-rose')
        and not ('Garantie et retour : 24 h' = any(highlights));
  end if;

  -- Version 3 : visuels de fournisseurs, seulement à la place d'un dessin provisoire ou d'une
  -- ancienne photo d'exemple (une photo déposée dans l'admin n'est jamais remplacée)
  if v_version < 3 then
    update public.products set images = array['/photos/fournisseurs/samsung-galaxy-a07-noir.webp', '/photos/fournisseurs/samsung-galaxy-a07-vert.webp']::text[], image_bg = coalesce(image_bg, '#ffffff')
      where slug = 'samsung-galaxy-a07-128go' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
    update public.products set images = array['/photos/fournisseurs/samsung-galaxy-a07-noir.webp']::text[], image_bg = coalesce(image_bg, '#ffffff')
      where slug = 'samsung-galaxy-a07-64go' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
    update public.products set images = array['/photos/fournisseurs/samsung-galaxy-z-fold-8-gris.webp', '/photos/fournisseurs/samsung-galaxy-z-fold-8-profil.webp', '/photos/fournisseurs/samsung-galaxy-z-fold-8-blanc.webp']::text[], image_bg = coalesce(image_bg, '#ffffff')
      where slug = 'samsung-galaxy-z-fold-8' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
    update public.products set images = array['/photos/fournisseurs/tecno-pop-20-noir.webp']::text[], image_bg = coalesce(image_bg, '#ffffff')
      where slug = 'tecno-pop-20' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
    update public.products set images = array['/photos/fournisseurs/casque-super-bass-noir-orange.webp']::text[], image_bg = coalesce(image_bg, '#ffffff')
      where slug = 'casque-bluetooth-super-bass' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
    update public.products set images = array['/photos/fournisseurs/ecouteurs-conduction-air-blanc.webp']::text[], image_bg = coalesce(image_bg, '#ffffff')
      where slug = 'ecouteurs-conduction-air-yesido' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
    update public.products set images = array['/photos/fournisseurs/station-charge-3-en-1-noire.webp', '/photos/fournisseurs/station-charge-3-en-1-appareils.webp', '/photos/fournisseurs/station-charge-3-en-1-schema.webp', '/photos/station-charge-3en1-627.webp']::text[], image_bg = coalesce(image_bg, '#ffffff')
      where slug = 'station-charge-sans-fil-3-en-1' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
    update public.products set images = array['/photos/fournisseurs/ecouteurs-hepu-hp-685.webp']::text[]
      where slug = 'ecouteurs-hepu-hp-685' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
    update public.products set images = array['/photos/fournisseurs/ecouteurs-hepu-h639.webp', '/photos/fournisseurs/ecouteurs-hepu-h639-autonomie.webp']::text[], image_bg = coalesce(image_bg, '#ffffff')
      where slug = 'ecouteurs-hepu-h639' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
    update public.products set images = array['/photos/fournisseurs/tablette-ecriture-lcd-rose.webp']::text[], image_bg = coalesce(image_bg, '#ffffff')
      where slug = 'tablette-ecriture-lcd-rose' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
    -- Écouteurs à conduction d'air : produit vendu blanc, sans marque visible (la marque Yesido
    -- ne venait que de l'ancienne photo noire) ; seulement si la valeur d'exemple est restée
    update public.products set brand = '' where slug = 'ecouteurs-conduction-air-yesido' and brand = 'Yesido';
  end if;

  -- Version 4 : visuels officiels de marques (CREDITS-IMAGES.md), même règle
  if v_version < 4 then
    update public.products set images = array['/photos/officielles/samsung-galaxy-a17-noir.webp', '/photos/officielles/samsung-galaxy-a17-noir-dos.webp', '/photos/officielles/samsung-galaxy-a17-noir-profil.webp']::text[], image_bg = coalesce(image_bg, '#ffffff')
      where slug = 'samsung-galaxy-a17' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
    update public.products set images = array['/photos/officielles/samsung-galaxy-a16-noir.webp', '/photos/officielles/samsung-galaxy-a16-gris.webp']::text[], image_bg = coalesce(image_bg, '#ffffff')
      where slug = 'samsung-galaxy-a16' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
  end if;

  -- Version 5 : images illustratives (CREDITS-IMAGES.md), même règle
  if v_version < 5 then
    update public.products set images = array['/photos/illustratives/tecno-spark-40.webp']::text[], image_bg = coalesce(image_bg, '#111111')
      where slug = 'tecno-spark-40' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
    update public.products set images = array['/photos/illustratives/ecouteurs-sans-fil.webp']::text[]
      where slug = 'ecouteurs-sans-fil' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
    update public.products set images = array['/photos/illustratives/verre-trempe.webp']::text[], image_bg = coalesce(image_bg, '#a6bbc2')
      where slug = 'verre-trempe' and not exists (select 1 from unnest(images) i where i not like '/photos/provisoire/%' and i <> all (array['/photos/ecouteurs-conduction-yesido-640.webp', '/photos/station-charge-3en1-627.webp']::text[]));
  end if;

  -- Version 6 : brouillons MASQUÉS (nom et prix à confirmer par le client, publication depuis
  -- l'admin) ; créés seulement s'ils n'existent pas : un produit déjà là n'est jamais modifié
  insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
  select 'Écouteurs Hepu HP-685', 'ecouteurs-hepu-hp-685', 'Écouteurs Hepu HP-685, ouverts sur l''oreille.', (select id from public.categories where slug = 'ecouteurs-casques'), 'Hepu', 12500, null, 0, 'neuf', null, null, false, false, false, null, false, null, array['/photos/fournisseurs/ecouteurs-hepu-hp-685.webp']::text[], '{}'::jsonb, array['Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '100 milliseconds'
  on conflict (slug) do nothing;
  insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
  select 'Écouteurs Hepu H639', 'ecouteurs-hepu-h639', 'Écouteurs sans fil Hepu avec leur boîtier de charge.', (select id from public.categories where slug = 'ecouteurs-casques'), 'Hepu', 13500, null, 0, 'neuf', null, null, false, false, false, null, false, '#ffffff', array['/photos/fournisseurs/ecouteurs-hepu-h639.webp', '/photos/fournisseurs/ecouteurs-hepu-h639-autonomie.webp']::text[], '{}'::jsonb, array['Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '101 milliseconds'
  on conflict (slug) do nothing;
  insert into public.products (name, slug, description, category_id, brand, price, old_price, stock, condition, grade, battery, is_new, is_featured, is_active, tag, free_delivery, image_bg, images, variants, highlights, specs, created_at)
  select 'Tablette d''écriture LCD rose', 'tablette-ecriture-lcd-rose', 'Tablette d''écriture LCD rose avec son stylet.', (select id from public.categories where slug = 'gadgets'), '', 0, null, 0, 'neuf', null, null, false, false, false, null, false, '#ffffff', array['/photos/fournisseurs/tablette-ecriture-lcd-rose.webp']::text[], '{"price_on_request":true}'::jsonb, array['Garantie et retour : 24 h']::text[], '[]'::jsonb, now() + interval '102 milliseconds'
  on conflict (slug) do nothing;

  -- Marqueur : un second passage ne modifie plus rien
  insert into public.settings (key, value) values ('import_fiche_client', jsonb_build_object('applied_at', now(), 'source', 'Fiche client du 30/11/2026', 'version', 6))
  on conflict (key) do update set value = public.settings.value || jsonb_build_object('version', 6, 'updated_at', now());
  if v_version < 1 then
    raise notice 'Fiche client importée : 30 produits en vente, 5 masqués.';
  else
    raise notice 'Mise à jour de suivi appliquée : 30 produits en vente, 5 masqués.';
  end if;
end
$import$;

commit;
