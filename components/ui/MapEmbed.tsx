"use client";

import { useState } from "react";
import { HexPattern } from "@/components/ui/Hex";
import { IconPin } from "@/components/ui/icons";

/**
 * Plan Google Maps chargé seulement à la demande : l'iframe tire environ 400 Ko de
 * JavaScript de Google, trop lourd sur une connexion 3G pour un plan que la plupart
 * des visiteurs ne regardent pas. En attendant, un aperçu léger (adresse, bouton) ;
 * le bouton « Itinéraire » de la page reste disponible à côté.
 */
export function MapEmbed({ src, title, address }: { src: string; title: string; address: string }) {
  const [shown, setShown] = useState(false);
  if (shown) {
    return (
      <iframe
        src={src}
        title={title}
        referrerPolicy="no-referrer-when-downgrade"
        className="absolute inset-2 h-[calc(100%-1rem)] w-[calc(100%-1rem)] rounded-[1.25rem] border-0 bg-raised"
      />
    );
  }
  return (
    <div className="absolute inset-2 flex flex-col items-center justify-center gap-4 overflow-hidden rounded-[1.25rem] bg-navy p-6 text-center">
      <HexPattern />
      <span className="relative grid size-14 place-items-center rounded-full bg-accent text-on-accent shadow-soft">
        <IconPin size={26} />
      </span>
      <p className="relative max-w-xs text-[0.9375rem] font-semibold">{address}</p>
      <button
        type="button"
        onClick={() => setShown(true)}
        className="relative inline-flex min-h-11 items-center rounded-full bg-fg px-5 text-[0.9375rem] font-semibold text-canvas shadow-soft transition hover:brightness-95"
      >
        Afficher le plan
      </button>
    </div>
  );
}
