import type { Metadata } from "next";
import Link from "next/link";
import { customerSorts, listCustomers, type CustomerSort } from "@/lib/admin/customers";
import { AdminPage } from "@/components/admin/AdminPage";
import { CustomerList } from "@/components/admin/customers/CustomerList";
import { CustomerSearch } from "@/components/admin/customers/CustomerSearch";

export const metadata: Metadata = { title: "Clients" };

const empty = (title: string, text: string) => (
  <div className="rounded-card bg-surface p-6 text-center shadow-soft">
    <p className="font-semibold">{title}</p>
    <p className="mt-1 text-sm text-muted">{text}</p>
  </div>
);

/**
 * Clients par numéro de téléphone : commandes et réparations regroupées, y compris
 * celles passées sans compte. Les comptes inscrits ont leur page : Comptes clients.
 */
export default async function AdminCustomersPage({ searchParams }: PageProps<"/admin/clients">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 60) : undefined;
  const sort = (typeof sp.tri === "string" && sp.tri in customerSorts ? sp.tri : "recent") as CustomerSort;
  const { customers, ready } = await listCustomers(q, sort);

  return (
    <AdminPage
      title="Clients"
      description={
        <>
          Tous les numéros qui ont commandé ou demandé une réparation, avec ou sans compte. Comptes inscrits :{" "}
          <Link href="/admin/comptes-clients" className="font-semibold whitespace-nowrap text-accent hover:underline">
            Comptes clients
          </Link>
          .
        </>
      }
    >
      <CustomerSearch sorts={customerSorts} />
      <div className="mt-4">
        {!ready ? (
          empty("Liste indisponible.", "Elle apparaîtra après la mise à jour de la base (fichier all-in-one.sql).")
        ) : !customers.length ? (
          q ? (
            empty(`Aucun client pour « ${q} ».`, "Vérifiez le numéro ou essayez une partie du nom.")
          ) : (
            empty("Pas encore de client.", "Chaque commande ou demande de réparation ajoute son auteur ici, automatiquement.")
          )
        ) : (
          <>
            <p className="mb-3 text-sm text-muted">
              {customers.length} client{customers.length > 1 ? "s" : ""}
              {customers.length >= 300 && " (les 300 premiers : précisez la recherche)"}
            </p>
            <CustomerList customers={customers} />
          </>
        )}
      </div>
    </AdminPage>
  );
}
