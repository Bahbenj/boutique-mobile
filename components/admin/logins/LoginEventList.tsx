import { siteConfig } from "@/config/site";
import type { LoginEvent } from "@/lib/admin/login-events";
import { cn } from "@/lib/utils";

const when = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: siteConfig.timeZone });

/** Libellé et ton de chaque résultat (charte : ni rouge ni jaune, échecs en lavande). */
const outcomes: Record<LoginEvent["outcome"], { label: string; tone: "ok" | "info" | "fail" }> = {
  success: { label: "Connexion réussie", tone: "ok" },
  password_ok: { label: "Mot de passe correct, code attendu", tone: "info" },
  bad_password: { label: "Mot de passe incorrect", tone: "fail" },
  bad_code: { label: "Code à 6 chiffres incorrect", tone: "fail" },
  locked: { label: "Bloqué (trop d'essais)", tone: "fail" },
  not_staff: { label: "Compte hors de l'équipe", tone: "fail" },
  robot: { label: "Vérification anti-robot refusée", tone: "fail" },
};

const toneClass = {
  ok: "bg-success-soft text-fg",
  info: "bg-raised text-fg ring-1 ring-line",
  fail: "bg-danger-soft text-danger",
};

function Outcome({ e }: { e: LoginEvent }) {
  const o = outcomes[e.outcome];
  return <span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-semibold", toneClass[o.tone])}>{o.label}</span>;
}

/** Journal des connexions : cartes sur mobile, tableau sur ordinateur. */
export function LoginEventList({ events }: { events: LoginEvent[] }) {
  return (
    <>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:hidden">
        {events.map((e) => (
          <li key={e.id} className="rounded-card bg-surface p-4 shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Outcome e={e} />
              <time dateTime={e.created_at} className="text-sm text-muted tabular-nums">
                {when.format(new Date(e.created_at))}
              </time>
            </div>
            <p className="mt-2 truncate font-semibold">{e.email || "E-mail inconnu"}</p>
            <p className="text-sm text-muted">
              {e.device}
              {e.ip_hint && ` · réseau ${e.ip_hint}`}
            </p>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto rounded-card bg-surface shadow-soft lg:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Connexions à l&apos;administration</caption>
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 text-start font-semibold">Heure</th>
              <th scope="col" className="px-3 py-3 text-start font-semibold">Résultat</th>
              <th scope="col" className="px-3 py-3 text-start font-semibold">E-mail saisi</th>
              <th scope="col" className="px-3 py-3 text-start font-semibold">Appareil</th>
              <th scope="col" className="px-4 py-3 text-start font-semibold">Réseau</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {events.map((e) => (
              <tr key={e.id}>
                <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                  <time dateTime={e.created_at}>{when.format(new Date(e.created_at))}</time>
                </td>
                <td className="px-3 py-3">
                  <Outcome e={e} />
                </td>
                <td className="px-3 py-3">
                  {/* Largeur bornée sur un bloc : max-width est ignoré sur une cellule de tableau */}
                  <span className="block max-w-56 truncate">{e.email || "—"}</span>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">{e.device}</td>
                <td className="px-4 py-3 whitespace-nowrap text-muted tabular-nums">{e.ip_hint || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
