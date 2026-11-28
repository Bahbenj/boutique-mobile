"use client";

import { useEffect, useRef } from "react";

/**
 * Case « Je ne suis pas un robot » de Cloudflare Turnstile.
 * Rien n'est affiché sans NEXT_PUBLIC_TURNSTILE_SITE_KEY (désactivé).
 * Le widget ajoute au formulaire un champ caché « cf-turnstile-response » (jeton),
 * vérifié par le serveur (lib/turnstile.ts). Jeton à usage unique : changer
 * `resetKey` après chaque envoi en redemande un.
 */

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let loading: Promise<TurnstileApi> | null = null;
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile")));
    s.onerror = () => {
      loading = null; // nouvel essai au prochain affichage
      reject(new Error("turnstile"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export const turnstileOn = Boolean(SITE_KEY);

export function Turnstile({ action, resetKey, className }: { action: string; resetKey?: unknown; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);

  useEffect(() => {
    if (!SITE_KEY || !box.current) return;
    let cancelled = false;
    loadTurnstile()
      .then((t) => {
        if (cancelled || !box.current || widget.current) return;
        widget.current = t.render(box.current, {
          sitekey: SITE_KEY,
          action,
          theme: "dark",
          language: "fr",
          // 360 px : la taille normale (300 px) déborderait d'une carte étroite
          size: box.current.clientWidth < 300 ? "compact" : "flexible",
          "refresh-expired": "auto",
        });
      })
      .catch(() => {
        // Script bloqué ou réseau coupé : le serveur refusera l'envoi avec un message clair
      });
    return () => {
      cancelled = true;
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, [action]);

  // Après chaque envoi (réussi ou non), le jeton est consommé : on en redemande un
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (widget.current) window.turnstile?.reset(widget.current);
  }, [resetKey]);

  if (!SITE_KEY) return null;
  return <div ref={box} className={className ?? "min-h-[65px]"} data-turnstile />;
}
