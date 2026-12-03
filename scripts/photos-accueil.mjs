/**
 * Vitrines du hero de l'accueil, composées à partir des visuels du catalogue
 * (public/photos/officielles et public/photos/fournisseurs : produits vendus par la
 * boutique, aucune autre marque). Chaque visuel est posé entier (« contain ») dans
 * sa case, sur fond blanc : jamais rogné ni déformé.
 * → public/photos/accueil/*.webp (1200 px de large, qualité 80).
 * Usage : node scripts/photos-accueil.mjs
 */
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const pub = join(process.cwd(), "public");
const out = join(pub, "photos", "accueil");
mkdirSync(out, { recursive: true });
const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };

/** Grille de `cols` colonnes, cases de `cell` px, chaque visuel entier avec une marge. */
async function grid(name, files, cols, cell) {
  const rows = Math.ceil(files.length / cols);
  const inner = Math.round(cell * 0.86);
  const tiles = await Promise.all(
    files.map(async (file, i) => {
      const input = await sharp(join(pub, file)).flatten({ background: WHITE }).trim({ background: "#ffffff", threshold: 12 }).toBuffer();
      const buf = await sharp(input).resize({ width: inner, height: inner, fit: "contain", background: WHITE }).toBuffer();
      return { input: buf, left: (i % cols) * cell + (cell - inner) / 2, top: Math.floor(i / cols) * cell + (cell - inner) / 2 };
    }),
  );
  const info = await sharp({ create: { width: cols * cell, height: rows * cell, channels: 4, background: WHITE } })
    .composite(tiles.map((t) => ({ ...t, left: Math.round(t.left), top: Math.round(t.top) })))
    .flatten({ background: WHITE })
    .webp({ quality: 80 })
    .toFile(join(out, `${name}.webp`));
  console.log(`${name}.webp : ${info.width} × ${info.height}, ${Math.round(info.size / 1024)} Ko`);
}

// Téléphones : Galaxy A17, Galaxy A07, Tecno Pop 20, Galaxy Z Fold 8 (2 × 2)
await grid(
  "vitrine-telephones",
  [
    "photos/officielles/samsung-galaxy-a17-noir.webp",
    "photos/fournisseurs/samsung-galaxy-a07-noir.webp",
    "photos/fournisseurs/tecno-pop-20-noir.webp",
    "photos/fournisseurs/samsung-galaxy-z-fold-8-gris.webp",
  ],
  2,
  600,
);
// Accessoires : casque Super Bass, station de charge 3 en 1 (côte à côte)
await grid("vitrine-accessoires", ["photos/fournisseurs/casque-super-bass-noir-orange.webp", "photos/fournisseurs/station-charge-3-en-1-noire.webp"], 2, 600);
