import type { NextConfig } from "next";

// Domaine du projet Supabase (photos de l'admin), y compris un domaine personnalisé
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL) : null;

// Démo : en-tête « noindex » sur toutes les pages tant que le lancement n'est pas décidé
const allowIndexing = process.env.NEXT_PUBLIC_ALLOW_INDEXING === "1";
const isDev = process.env.NODE_ENV === "development";
// Cloudflare Turnstile (anti-robot) : son script et son cadre, seulement si la clé du site est posée
const turnstile = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ? " https://challenges.cloudflare.com" : "";

/**
 * Politique de sécurité du contenu (CSP). Sans nonce, volontairement : un nonce
 * rendrait chaque page dynamique (plus de prérendu partiel, site plus lent).
 * Les scripts en ligne de Next.js restent donc permis ('unsafe-inline'), mais
 * seuls ces domaines peuvent fournir scripts, images, connexions et cadres :
 *   Supabase (photos), Meta Pixel (si activé), Google Maps (plan
 *   intégré), Unsplash (visuels provisoires), Cloudflare Turnstile (anti-robot,
 *   si activé). Ajouter ici tout nouveau service.
 */
const supabaseOrigin = supabase ? supabase.origin : "https://*.supabase.co";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://connect.facebook.net${turnstile}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabaseOrigin} https://images.unsplash.com https://www.facebook.com`,
  `media-src 'self' blob: ${supabaseOrigin}`,
  "font-src 'self' data:",
  // Le navigateur ne parle plus jamais directement à Supabase (session HttpOnly, photos envoyées par le serveur)
  `connect-src 'self' https://connect.facebook.net https://www.facebook.com${isDev ? " ws:" : ""}`,
  `frame-src https://www.google.com https://maps.google.com${turnstile}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  `form-action 'self' ${supabaseOrigin} https://accounts.google.com`,
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  // HTTPS imposé pendant un an (ignoré par le navigateur tant que le site est en HTTP)
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Position : carnet d'adresses ; appareil photo : photos d'avis et de l'admin (champ fichier)
  { key: "Permissions-Policy", value: "geolocation=(self), camera=(self), microphone=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Photos envoyées par le serveur (lib/upload-action.ts) : compressées à ~300 Ko, 3 Mo au plus
    serverActions: { bodySizeLimit: "4mb" },
  },
  // Serveur privé : identifiant de version (commit git, posé par deploy/mise-a-jour.sh). Un
  // visiteur resté sur l'ancienne version recharge proprement la page au lieu d'une erreur.
  // Vercel gère cela tout seul (variable absente = réglage de Vercel).
  ...(process.env.DEPLOYMENT_VERSION ? { deploymentId: process.env.DEPLOYMENT_VERSION } : {}),
  async headers() {
    return [
      { source: "/:path*", headers: [...securityHeaders, ...(allowIndexing ? [] : [{ key: "X-Robots-Tag", value: "noindex, nofollow" }])] },
      // Photos, logos et vidéos de public/ (noms stables, changés seulement au déploiement) :
      // un jour en cache, puis resservis pendant la revalidation (au lieu de max-age=0)
      ...["/photos/:path*", "/brand/:path*"].map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      })),
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  allowedDevOrigins: ["boutique.test"],
  images: {
    formats: ["image/avif", "image/webp"],
    qualities: [60, 75],
    // Images optimisées (AVIF/WebP) gardées un jour au lieu de 4 heures
    minimumCacheTTL: 86400,
    // Placeholders Unsplash en attendant les photos du magasin
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com", pathname: "/**" },
      // Photos envoyées depuis l'admin (Supabase Storage, bucket public « catalog »)
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
      ...(supabase && !supabase.hostname.endsWith(".supabase.co")
        ? [
            {
              protocol: supabase.protocol.replace(":", "") as "http" | "https",
              hostname: supabase.hostname,
              port: supabase.port,
              pathname: "/storage/v1/object/public/**",
            },
          ]
        : []),
    ],
  },
  turbopack: {
    root: __dirname, // un package-lock.json parent fausserait la racine détectée
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
