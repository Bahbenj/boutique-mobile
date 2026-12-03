/**
 * Visuels officiels des marques, trouvés sur Internet pour des produits sans photo
 * du client (provenance, date et confiance : CREDITS-IMAGES.md). Provisoires : à
 * remplacer par les vraies photos du client. Originaux dans reference-client/web/
 * (hors du dépôt) → public/photos/officielles/*.webp : fond blanc, marges vides
 * retirées puis liseré régulier, 1200 px au plus, qualité 80.
 * Usage : node scripts/photos-officielles.mjs
 */
import sharp from "sharp";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const src = join(process.cwd(), "reference-client", "web");
const out = join(process.cwd(), "public", "photos", "officielles");
mkdirSync(out, { recursive: true });

/** [fichier d'origine, nom publié] */
const images = [
  ["a17-face-dos.png", "samsung-galaxy-a17-noir"],
  ["a17-dos.png", "samsung-galaxy-a17-noir-dos"],
  ["a17-profil.png", "samsung-galaxy-a17-noir-profil"],
  ["a16-noir.jpg", "samsung-galaxy-a16-noir"],
  ["a16-gris.jpg", "samsung-galaxy-a16-gris"],
];

for (const [file, name] of images) {
  const input = join(src, file);
  if (!existsSync(input)) {
    console.warn(`absent : ${file}`);
    continue;
  }
  const white = { r: 255, g: 255, b: 255, alpha: 1 };
  const flat = await sharp(input).flatten({ background: white }).toBuffer();
  const trimmed = await sharp(flat).trim({ background: "#ffffff", threshold: 12 }).toBuffer();
  const { width, height } = await sharp(trimmed).metadata();
  const pad = Math.round(Math.max(width, height) * 0.06);
  const info = await sharp(trimmed)
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: white })
    .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toFile(join(out, `${name}.webp`));
  console.log(`${name}.webp : ${info.width} × ${info.height}, ${Math.round(info.size / 1024)} Ko`);
}
