"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { IconPause, IconPlay } from "@/components/ui/icons";

/**
 * Courte vidéo d'atelier (page /reparation) : muette, en boucle, sans contrôles natifs.
 * Rien n'est chargé avant qu'elle soit visible (preload="none" + image d'aperçu) ;
 * lecture automatique seulement à l'écran et jamais si le visiteur a demandé
 * « réduire les animations ». Bouton lecture / pause toujours disponible ; une
 * pause choisie par le visiteur n'est jamais annulée par le défilement.
 */
export function WorkshopVideo({ mp4, webm, poster, label }: { mp4: string; webm: string; poster: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const userPaused = useRef(false);
  const reduce = useReducedMotion();
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video || reduce) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !userPaused.current) video.play().catch(() => setPlaying(false));
        else if (!entry.isIntersecting) video.pause();
      },
      { threshold: 0.4 },
    );
    io.observe(video);
    return () => io.disconnect();
  }, [reduce]);

  const toggle = () => {
    const video = ref.current;
    if (!video) return;
    if (video.paused) {
      userPaused.current = false;
      video.play().catch(() => setPlaying(false));
    } else {
      userPaused.current = true;
      video.pause();
    }
  };

  return (
    <figure className="relative mx-auto w-full max-w-[18rem] overflow-hidden rounded-card bg-raised shadow-soft ring-1 ring-fg/8">
      <video
        ref={ref}
        muted
        loop
        playsInline
        preload="none"
        poster={poster}
        aria-label={label}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="aspect-[464/832] w-full object-cover"
      >
        <source src={webm} type="video/webm" />
        <source src={mp4} type="video/mp4" />
      </video>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={playing}
        aria-label={playing ? "Mettre la vidéo en pause" : "Lire la vidéo"}
        className="absolute end-3 bottom-3 grid size-11 place-items-center rounded-full bg-canvas/80 text-fg ring-1 ring-fg/15 backdrop-blur transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {playing ? <IconPause size={18} /> : <IconPlay size={18} />}
      </button>
    </figure>
  );
}
