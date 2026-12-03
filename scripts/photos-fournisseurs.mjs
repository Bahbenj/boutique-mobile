/**
 * Visuels de marques ou de fournisseurs envoyés par le client sur WhatsApp
 * (reference-client/photos/, noms d'origine, hors du dépôt) → public/photos/fournisseurs/.
 * Images PROVISOIRES, à remplacer par les vraies photos du client. WebP, 1200 px
 * au plus, qualité 80, métadonnées retirées ; seul un liseré de capture est rogné.
 * Les images mises de côté (produit absent de la fiche, couleur non vendue,
 * affiche, association douteuse) sont listées dans A-FAIRE-AVANT-LANCEMENT.md.
 * Usage : node scripts/photos-fournisseurs.mjs
 */
import sharp from "sharp";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const src = join(process.cwd(), "reference-client", "photos");
const out = join(process.cwd(), "public", "photos", "fournisseurs");
mkdirSync(out, { recursive: true });

const W = (stamp) => `WhatsApp_Image_2026-11-30_at_${stamp}.jpeg`;
/**
 * [fichier source, nom publié, liseré à rogner en px (ligne de capture sur un bord),
 *  ou zone à garder { top, height } (bandes noires, capture de statut WhatsApp)]
 */
const images = [
  [W("6.41.05_PM_1"), "tecno-pop-20-noir", 6],
  [W("6.41.06_PM_1"), "samsung-galaxy-a07-noir", 6],
  [W("6.41.06_PM"), "samsung-galaxy-a07-vert", 6],
  [W("6.41.07_PM_2"), "samsung-galaxy-z-fold-8-gris", 6],
  [W("6.41.07_PM"), "samsung-galaxy-z-fold-8-profil", 6],
  [W("6.41.07_PM_1"), "samsung-galaxy-z-fold-8-blanc", 6],
  [W("6.47.03_PM_3"), "casque-super-bass-noir-orange", 0],
  [W("6.47.03_PM_4"), "ecouteurs-conduction-air-blanc", 0],
  [W("6.47.04_PM"), "station-charge-3-en-1-noire", 0],
  [W("6.47.04_PM_1"), "station-charge-3-en-1-appareils", 0],
  [W("6.47.04_PM_2"), "station-charge-3-en-1-schema", 0],
  // Produits masqués en attendant le client (nom et prix à confirmer)
  [W("6.47.03_PM"), "ecouteurs-hepu-hp-685", { top: 103, height: 962 }], // bandes noires retirées
  [W("6.47.03_PM_2"), "ecouteurs-hepu-h639", 0],
  [W("6.47.03_PM_1"), "ecouteurs-hepu-h639-autonomie", 0],
  [W("6.46.59_PM"), "tablette-ecriture-lcd-rose", { top: 347, height: 586 }], // zone blanche du produit seulement
];

for (const [file, name, edge] of images) {
  const input = join(src, file);
  if (!existsSync(input)) {
    console.warn(`absent : ${file}`);
    continue;
  }
  const { width, height } = await sharp(input).metadata();
  const area =
    typeof edge === "number"
      ? { left: edge, top: edge, width: width - 2 * edge, height: height - 2 * edge }
      : { left: 0, top: edge.top, width, height: edge.height };
  const info = await sharp(input)
    .extract(area)
    .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toFile(join(out, `${name}.webp`));
  console.log(`${name}.webp : ${info.width} × ${info.height}, ${Math.round(info.size / 1024)} Ko`);
}
