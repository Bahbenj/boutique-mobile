import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { siteConfig } from "@/config/site";

/**
 * Aperçu affiché quand on partage un lien du site (WhatsApp, Facebook) :
 * logo du client, slogan et ville, aux couleurs du thème. Généré au build
 * (aucune photo inventée). Une fiche produit garde son propre aperçu (photo du produit).
 */
export const alt = `${siteConfig.name} · ${siteConfig.slogan}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const logo = await readFile(join(process.cwd(), "public/brand/logo-mobile-empire-clair.png"));

export default async function OpenGraphImage() {
  const src = `data:image/png;base64,${logo.toString("base64")}`;
  const { theme } = siteConfig;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: `radial-gradient(circle at 50% 35%, ${theme.navy} 0%, ${theme.canvas} 70%)`,
          color: theme.fg,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse n'accepte que <img> */}
        <img src={src} width={536} height={291} alt="" />
        <div style={{ marginTop: 36, fontSize: 44, fontWeight: 700, color: theme.gold }}>{siteConfig.slogan}</div>
        <div style={{ marginTop: 14, fontSize: 30, color: theme.muted }}>
          {`Smartphones, accessoires et réparation · ${siteConfig.address.district}, ${siteConfig.address.city}`}
        </div>
      </div>
    ),
    size,
  );
}
