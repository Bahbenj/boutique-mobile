/**
 * Images illustratives : ce ne sont pas les photos du produit vendu, mais une image
 * du même modèle (visuel officiel de la marque) ou du même type de produit (banque
 * d'images libre, sans marque visible). Affichées avec la mention « Image illustrative »
 * (`illustration()` dans data/products.ts) ; provenance, licence et confiance :
 * CREDITS-IMAGES.md. Provisoires : à remplacer par les vraies photos du client.
 * Originaux dans reference-client/web/ (hors du dépôt) → public/photos/illustratives/*.webp :
 * recadrage seulement (jamais de déformation ni de retouche du produit), 1200 px au plus,
 * qualité 80. Couleur du coin bas droit affichée pour un éventuel `imageBg`.
 * Usage : node scripts/photos-illustratives.mjs
 */
import sharp from "sharp";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const src = join(process.cwd(), "reference-client", "web");
const out = join(process.cwd(), "public", "photos", "illustratives");
mkdirSync(out, { recursive: true });

/** [fichier d'origine, nom publié, recadrage éventuel { left, top, width, height } en px] */
const images = [
  // Tecno (site officiel), Spark 40 : image entière
  ["tecno-spark-40-images-color-5-r-2-pc-1.jpg", "tecno-spark-40"],
  // Pexels 7417547 : boîtier et écouteurs, marges réduites
  ["pexels-7417547.jpg", "ecouteurs-sans-fil", { left: 250, top: 120, width: 700, height: 560 }],
  // Pexels 7742507 : le verre seul, tenu par une main ; le téléphone de marque à côté est retiré
  ["pexels-7742507.jpg", "verre-trempe", { left: 280, top: 555, width: 560, height: 680 }],
];

for (const [file, name, crop] of images) {
  const input = join(src, file);
  if (!existsSync(input)) {
    console.warn(`absent : ${file}`);
    continue;
  }
  const base = crop ? sharp(input).extract(crop) : sharp(input);
  const buffer = await base.toBuffer();
  const { width, height } = await sharp(buffer).metadata();
  const corner = await sharp(buffer).extract({ left: width - 10, top: height - 10, width: 8, height: 8 }).stats();
  const hex = `#${corner.channels.slice(0, 3).map((c) => Math.round(c.mean).toString(16).padStart(2, "0")).join("")}`;
  const info = await sharp(buffer)
    .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toFile(join(out, `${name}.webp`));
  console.log(`${name}.webp : ${info.width} × ${info.height}, ${Math.round(info.size / 1024)} Ko, fond ${hex}`);
}
