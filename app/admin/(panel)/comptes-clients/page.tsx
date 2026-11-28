import type { Metadata } from "next";
import Link from "next/link";
import { listAccounts } from "@/lib/admin/accounts";
import { ACCOUNTS_PER_PAGE, parseAccountFilters } from "@/lib/admin/accounts-shared";
import { AdminPage } from "@/components/admin/AdminPage";
import { AccountFilters } from "@/components/admin/accounts/AccountFilters";
import { AccountTable } from "@/components/admin/accounts/AccountTable";
import { ExportAccountsButton } from "@/components/admin/accounts/ExportAccountsButton";
import { buttonClasses } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Comptes clients" };

/**
 * Comptes clients inscrits sur le site (jamais l'équipe), propriétaire et gérant.
 * Distinct de « Clients » (numéros de téléphone tirés des commandes).
 */
export default async function AdminAccountsPage({ searchParams }: PageProps<"/admin/comptes-clients">) {
  const sp = await searchParams;
  const filters = parseAccountFilters(sp);
  const { ready, rows, total, page } = await listAccounts(filters);
  const pages = Math.max(1, Math.ceil(total / ACCOUNTS_PER_PAGE));
  const filtered = Boolean(filters.q || filters.methode || filters.confirme || filters.statut || filters.commandes);
  const pageHref = (p: number) => {
    const next = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][]);
    next.set("page", String(p));
    return `/admin/comptes-clients?${next}`;
  };

  return (
    <AdminPage
      title="Comptes clients"
      description={ready ? `${total} compte${total > 1 ? "s" : ""}${filtered ? " (filtrés)" : ""} inscrit${total > 1 ? "s" : ""} sur le site` : undefined}
      actions={ready && total > 0 ? <ExportAccountsButton /> : undefined}
    >
      <AccountFilters />
      <div className="mt-4">
        {!ready ? (
          <p className="rounded-card bg-surface p-6 text-center shadow-soft">
            <span className="block font-semibold">Comptes indisponibles.</span>
            <span className="mt-1 block text-sm text-muted">Ils apparaîtront après la mise à jour de la base (fichier all-in-one.sql).</span>
          </p>
        ) : rows.length ? (
          <AccountTable rows={rows} />
        ) : (
          <p className="rounded-card bg-surface p-8 text-center font-semibold shadow-soft">
            {filtered ? "Aucun compte ne correspond à ces critères." : "Pas encore de compte client : chaque inscription sur le site apparaîtra ici."}
          </p>
        )}
      </div>
      {pages > 1 && (
        <nav aria-label="Pages" className="mt-5 flex items-center justify-center gap-2">
          {page > 1 && (
            <Link href={pageHref(page - 1)} className={buttonClasses("light", "sm", "shadow-soft")}>
              ← Précédents
            </Link>
          )}
          <span className="px-2 text-sm text-muted tabular-nums">
            Page {page} / {pages}
          </span>
          {page < pages && (
            <Link href={pageHref(page + 1)} className={buttonClasses("light", "sm", "shadow-soft")}>
              Suivants →
            </Link>
          )}
        </nav>
      )}
    </AdminPage>
  );
}
