import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

/** Application installée (écran d'accueil du téléphone) : icônes du motif du logo (scripts/logo-3d.mjs). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: siteConfig.name,
    short_name: siteConfig.name,
    description: siteConfig.description,
    start_url: "/",
    display: "standalone",
    background_color: siteConfig.theme.canvas,
    theme_color: siteConfig.theme.canvas,
    lang: "fr",
    icons: [
      { src: "/brand/icone-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icone-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/icone-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
