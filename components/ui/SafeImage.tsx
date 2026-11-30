"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";

/** Visuel neutre (hexagone et sac, sans texte) quand une photo ne se charge pas. */
export const IMAGE_FALLBACK = "/photos/provisoire/produit.svg";

/**
 * next/image qui ne montre jamais d'image cassée : une photo introuvable (fichier
 * retiré du stockage, lien erroné saisi dans l'admin) est remplacée par le visuel
 * neutre. Le style de recadrage reste celui demandé par la page.
 */
export function SafeImage({ src, alt, fallback = IMAGE_FALLBACK, ...props }: ImageProps & { fallback?: string }) {
  const [failed, setFailed] = useState<ImageProps["src"] | null>(null);
  const broken = failed === src;
  return (
    <Image
      {...props}
      alt={alt}
      src={broken ? fallback : src}
      onError={(e) => {
        if (!broken) setFailed(src);
        props.onError?.(e);
      }}
    />
  );
}
