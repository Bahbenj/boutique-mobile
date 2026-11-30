/**
 * Variantes du logo 3D du client (fond noir, 1254 × 1254) :
 * public/brand/logo-mobile-empire-3d.jpg (copie inchangée de
 * reference-client/logo-mobile-empire.jpg). Le logo lui-même n'est jamais
 * retouché : seulement recadré, redimensionné, et ses bords de fond noir
 * fondus (transparents) pour se poser sur le fond sombre du site.
 *  - logo-mobile-empire-3d-entete.webp : nom et sous-titre (en-tête, ~40 px de haut)
 *  - logo-mobile-empire-3d-embleme.webp : logo entier (pied de page)
 *  - app/icon.png, app/apple-icon.png, app/favicon.ico, public/brand/icone-192.png
 *    et icone-512.png : le motif (engrenage dans le « O »), sans texte
 *  - app/opengraph-image.jpg : partage WhatsApp / Facebook, 1200 × 630, logo centré sur noir
 * Usage : node scripts/logo-3d.mjs
 */
import sharp from "sharp";
import { copyFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const brand = join(root, "public", "brand");
const src = join(brand, "logo-mobile-empire-3d.jpg");
const clientFile = join(root, "reference-client", "logo-mobile-empire.jpg");
if (existsSync(clientFile)) copyFileSync(clientFile, src);
if (!existsSync(src)) throw new Error("Logo introuvable : reference-client/logo-mobile-empire.jpg ou public/brand/logo-mobile-empire-3d.jpg");

/** Fond du logo (noir légèrement dégradé) : couleur des visuels générés. */
const BG = { r: 14, g: 14, b: 14 };

/** Bords fondus : opacité qui monte de 0 à 1 sur `edge` pixels, sur les quatre côtés. */
async function feather(buffer, edge) {
  const { width, height } = await sharp(buffer).metadata();
  const mask = Buffer.alloc(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const d = Math.min(x, y, width - 1 - x, height - 1 - y);
      const t = Math.min(1, d / edge);
      mask[y * width + x] = Math.round(255 * t * t * (3 - 2 * t)); // lissé
    }
  }
  const alpha = await sharp(mask, { raw: { width, height, channels: 1 } }).png().toBuffer();
  return sharp(buffer).removeAlpha().joinChannel(alpha).png().toBuffer();
}

const crop = (left, top, width, height) => sharp(src).extract({ left, top, width, height }).toBuffer();

// En-tête : nom et sous-titre (bandeau 1145 × 240 de l'original), 4 × la hauteur affichée (40 px)
const band = await feather(await crop(70, 540, 1145, 240), 18);
await sharp(band).resize({ height: 160 }).webp({ quality: 82, alphaQuality: 90 }).toFile(join(brand, "logo-mobile-empire-3d-entete.webp"));

// Logo entier (éclairs, nom, sous-titre) : pied de page
const emblem = await feather(await crop(50, 270, 1180, 740), 40);
await sharp(emblem).resize({ width: 900 }).webp({ quality: 82, alphaQuality: 90 }).toFile(join(brand, "logo-mobile-empire-3d-embleme.webp"));

// Motif : l'engrenage dans le « O » (disque de l'original), sur fond sombre carré
const cx = 276, cy = 622, r = 66;
const disc = Buffer.from(`<svg width="${2 * r}" height="${2 * r}"><circle cx="${r}" cy="${r}" r="${r}" fill="#fff"/></svg>`);
const motif = await sharp(await crop(cx - r, cy - r, 2 * r, 2 * r))
  .composite([{ input: disc, blend: "dest-in" }])
  .png()
  .toBuffer();
async function icon(size, file, { radius = 0, fill = 0.78 } = {}) {
  const inner = Math.round(size * fill);
  const m = await sharp(motif).resize(inner, inner, { kernel: "lanczos3" }).toBuffer();
  const rounded = radius
    ? [{ input: Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="#fff"/></svg>`), blend: "dest-in" }]
    : [];
  const img = sharp({ create: { width: size, height: size, channels: 4, background: { ...BG, alpha: 1 } } })
    .composite([{ input: m, gravity: "center" }])
    .png();
  const flat = await img.toBuffer();
  const out = rounded.length ? await sharp(flat).composite(rounded).png().toBuffer() : flat;
  if (file) await sharp(out).toFile(file);
  return out;
}
await icon(512, join(root, "app", "icon.png"), { radius: 96 });
await icon(180, join(root, "app", "apple-icon.png")); // iOS arrondit lui-même
await icon(192, join(brand, "icone-192.png"));
await icon(512, join(brand, "icone-512.png"));

// favicon.ico : 16, 32 et 48 px (PNG dans un conteneur ICO)
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => icon(s, null, { fill: 0.92 })));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(s, e);
  header.writeUInt8(s, e + 1);
  header.writeUInt16LE(1, e + 4);
  header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(pngs[i].length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += pngs[i].length;
});
writeFileSync(join(root, "app", "favicon.ico"), Buffer.concat([header, ...pngs]));

// Partage (WhatsApp, Facebook) : 1200 × 630, logo entier centré sur noir. Fond = ton moyen
// du fond du logo autour de l'emblème (≈ 24), bords largement fondus : aucun cadre visible
const OG_BG = { r: 23, g: 23, b: 23 };
const og = await sharp(await feather(await crop(50, 270, 1180, 740), 110)).resize({ height: 560 }).toBuffer();
await sharp({ create: { width: 1200, height: 630, channels: 3, background: OG_BG } })
  .composite([{ input: og, gravity: "center" }])
  .jpeg({ quality: 86, mozjpeg: true })
  .toFile(join(root, "app", "opengraph-image.jpg"));

for (const f of ["logo-mobile-empire-3d-entete.webp", "logo-mobile-empire-3d-embleme.webp"]) {
  const { width, height } = await sharp(join(brand, f)).metadata();
  console.log(`public/brand/${f} : ${width} × ${height}`);
}
console.log("app/icon.png, app/apple-icon.png, app/favicon.ico, public/brand/icone-192.png, icone-512.png, app/opengraph-image.jpg");
