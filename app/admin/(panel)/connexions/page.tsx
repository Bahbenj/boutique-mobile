import type { Metadata } from "next";
import Link from "next/link";
import { listLoginEvents, loginFilters, type LoginFilter } from "@/lib/admin/login-events";
import { cn } from "@/lib/utils";
import { AdminPage } from "@/components/admin/AdminPage";
import { LoginEventList } from "@/components/admin/logins/LoginEventList";

export const metadata: Metadata = { title: "Connexions" };

/** Journal des connexions à l'admin, réussies et échouées (propriétaire seul). */
export default async function AdminLoginsPage({ searchParams }: PageProps<"/admin/connexions">) {
  const sp = await searchParams;
  const filter: LoginFilter = typeof sp.voir === "string" && sp.voir in loginFilters ? (sp.voir as LoginFilter) : "toutes";
  const { ready, events, failed24h } = await listLoginEvents(filter);

  return (
    <AdminPage
      title="Connexions"
      description="Chaque essai de connexion à l'administration : heure, résultat, appareil et réseau. Vous seul le voyez. Conservé 90 jours."
    >
      {ready && failed24h > 0 && (
        <p role="status" className="mb-4 rounded-card bg-accent-soft px-4 py-3 text-sm ring-1 ring-accent/30">
          <span className="font-semibold">
            {failed24h} essai{failed24h > 1 ? "s" : ""} refusé{failed24h > 1 ? "s" : ""} ces dernières 24 heures.
          </span>{" "}
          Si ce n&apos;était pas l&apos;équipe : changez le mot de passe concerné (Mon compte) et vérifiez les appareils de double authentification.
        </p>
      )}
      <nav aria-label="Filtrer les connexions" className="-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-2">
          {(Object.keys(loginFilters) as LoginFilter[]).map((f) => (
            <li key={f}>
              <Link
                href={f === "toutes" ? "/admin/connexions" : `/admin/connexions?voir=${f}`}
                aria-current={filter === f ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap ring-1",
                  filter === f ? "bg-accent-soft ring-accent" : "bg-surface ring-line hover:ring-fg/40",
                )}
              >
                {loginFilters[f]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {!ready ? (
        <p className="rounded-card bg-surface p-6 text-center text-sm text-muted shadow-soft">
          Le journal des connexions apparaîtra après la mise à jour de la base (fichier all-in-one.sql).
        </p>
      ) : events.length === 0 ? (
        <p className="rounded-card bg-surface p-6 text-center font-semibold shadow-soft">Rien à afficher pour l&apos;instant.</p>
      ) : (
        <LoginEventList events={events} />
      )}
    </AdminPage>
  );
}
