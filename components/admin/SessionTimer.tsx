"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { siteConfig } from "@/config/site";
import { clearSessionDraft, readSessionDraft, restoreSessionDraft, saveSessionDraft, type SessionDraft } from "@/lib/admin/session-draft";
import { Button } from "@/components/ui/Button";
import { IconClock } from "@/components/ui/icons";

const WARN_BEFORE = 15 * 60_000;
const time = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: siteConfig.timeZone });

/**
 * Session admin de 12 heures au plus (la limite est appliquée par le serveur et
 * la base ; ceci n'est que le confort) :
 *  - 15 minutes avant : « Votre session se termine à HH:MM » ;
 *  - à l'heure dite : les formulaires de la page sont gardés en brouillon local,
 *    puis retour à la connexion (mot de passe + code) ;
 *  - après la reconnexion, sur la même page : « Restaurer le brouillon ».
 */
export function SessionTimer({ expiresAt }: { expiresAt: string | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [warn, setWarn] = useState(false);
  const [draft, setDraft] = useState<SessionDraft | null>(null);
  const end = expiresAt ? new Date(expiresAt).getTime() : null;

  useEffect(() => {
    if (!end) return;
    const expire = () => {
      // Une seule fois par session : si l'horloge du téléphone avance sur celle du serveur,
      // le serveur (seul juge) laisse entrer, et la page ne doit pas boucler
      const flag = `admin-session-ended:${end}`;
      try {
        if (sessionStorage.getItem(flag)) return;
        sessionStorage.setItem(flag, "1");
      } catch {}
      saveSessionDraft();
      const next = location.pathname + location.search;
      // Le proxy constate la fin de session, déconnecte et affiche la connexion
      router.replace(`/admin/login?fin=1&next=${encodeURIComponent(next)}`);
    };
    const tick = () => {
      const left = end - Date.now();
      if (left <= 0) return expire();
      setWarn(left <= WARN_BEFORE);
    };
    tick();
    // À l'heure exacte (rappel et fin), toutes les 30 s par sécurité, et au retour sur
    // l'onglet (un téléphone en veille suspend les minuteries)
    const MAX = 2 ** 31 - 1;
    const left = end - Date.now();
    const timers = [left - WARN_BEFORE, left].filter((ms) => ms > 0 && ms < MAX).map((ms) => setTimeout(tick, ms + 50));
    const id = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      timers.forEach(clearTimeout);
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [end, router]);

  // Brouillon gardé à la fin de la session précédente, pour cette page
  useEffect(() => {
    const id = setTimeout(() => setDraft(readSessionDraft(pathname)), 600); // le formulaire est affiché
    return () => clearTimeout(id);
  }, [pathname]);

  return (
    <>
      {warn && end && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card bg-accent-soft px-4 py-3 text-sm ring-1 ring-accent/40">
          <IconClock size={18} className="shrink-0" />
          <p className="min-w-0 flex-1">
            <b>Votre session se termine à {time.format(new Date(end))}.</b> Enregistrez votre travail : vous devrez ensuite vous reconnecter (mot
            de passe et code). Un formulaire en cours sera gardé sur cet appareil.
          </p>
        </div>
      )}
      {draft && (
        <div role="status" data-no-draft className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card bg-surface px-4 py-3 text-sm shadow-soft ring-1 ring-line">
          <p className="min-w-0 flex-1">
            Brouillon gardé à {time.format(new Date(draft.savedAt))}, à la fin de votre session précédente.
          </p>
          <div className="flex gap-2 max-sm:w-full">
            <Button
              size="sm"
              variant="blue"
              className="max-sm:flex-1"
              onClick={() => {
                restoreSessionDraft(draft);
                setDraft(null);
              }}
            >
              Restaurer le brouillon
            </Button>
            <Button
              size="sm"
              variant="light"
              className="max-sm:flex-1"
              onClick={() => {
                clearSessionDraft(draft.path);
                setDraft(null);
              }}
            >
              Ignorer
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
