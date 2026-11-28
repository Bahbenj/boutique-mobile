import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getAccountDetail } from "@/lib/admin/accounts";
import { accountDate, accountDateTime } from "@/lib/admin/accounts-shared";
import type { OrderStatus } from "@/lib/admin/orders-shared";
import type { RepairStatus } from "@/lib/admin/repairs-shared";
import { requireAdmin } from "@/lib/auth";
import { formatMlPhone, telLink, waNumber } from "@/lib/phone";
import { formatPrice } from "@/lib/utils";
import { AdminPage } from "@/components/admin/AdminPage";
import { AccountActions } from "@/components/admin/accounts/AccountActions";
import { StatusBadge } from "@/components/admin/orders/StatusBadge";
import { RepairStatusBadge } from "@/components/admin/repairs/RepairStatusBadge";
import { buttonClasses } from "@/components/ui/Button";
import { IconPhone, IconWhatsApp } from "@/components/ui/icons";

export const metadata: Metadata = { title: "Compte client" };

const reviewStatus: Record<string, string> = { pending: "En attente", published: "Publié", rejected: "Refusé", hidden: "Masqué" };

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="rounded-card bg-surface p-5 shadow-soft">
      <h2 className="text-lg font-extrabold">
        {title}
        {count !== undefined && <span className="ms-2 text-sm font-semibold text-muted tabular-nums">{count}</span>}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const none = (text: string) => <p className="text-sm text-muted">{text}</p>;

/** Fiche d'un compte client. Chaque ouverture est inscrite au journal (« consultation »). */
export default async function AdminAccountPage({ params }: PageProps<"/admin/comptes-clients/[id]">) {
  const { id } = await params;
  const staff = await requireAdmin();
  const d = await getAccountDetail(id);
  if (!d) notFound();
  const a = d.account;
  const name = a.full_name || "Ce client";
  const suspended = Boolean(a.suspended_at);

  return (
    <AdminPage
      title={a.full_name || "Nom non renseigné"}
      description={
        <Link href="/admin/comptes-clients" className="font-semibold text-accent hover:underline">
          ← Comptes clients
        </Link>
      }
    >
      {suspended && (
        <div role="status" className="mb-4 rounded-card bg-danger-soft p-4 text-sm">
          <p className="font-bold text-danger">Compte suspendu le {accountDateTime.format(new Date(a.suspended_at!))}</p>
          <p className="mt-1">
            {a.suspended_reason ? `Motif : ${a.suspended_reason}. ` : ""}
            {a.suspended_by ? `Par ${a.suspended_by.split("@")[0]}.` : ""} Le client ne peut plus se connecter.
          </p>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-4">
          <Section title="Informations">
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">E-mail</dt>
              <dd className="break-all">{a.email}</dd>
              <dt className="text-muted">Téléphone</dt>
              <dd className="tabular-nums">{a.phone ? formatMlPhone(a.phone) : "à compléter"}</dd>
              <dt className="text-muted">Inscription</dt>
              <dd>{a.provider === "google" ? "Google" : "E-mail et mot de passe"}</dd>
              <dt className="text-muted">E-mail confirmé</dt>
              <dd>{a.email_confirmed ? "oui" : "non"}</dd>
              <dt className="text-muted">Inscrit le</dt>
              <dd>{accountDate.format(new Date(a.created_at))}</dd>
              <dt className="text-muted">Connexion</dt>
              <dd>{a.last_sign_in_at ? accountDateTime.format(new Date(a.last_sign_in_at)) : "jamais"}</dd>
              <dt className="text-muted">CGV</dt>
              <dd>{a.cgv_accepted_at ? `acceptées le ${accountDate.format(new Date(a.cgv_accepted_at))}` : "pas encore acceptées"}</dd>
            </dl>
            {a.phone && (
              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
                <a href={`https://wa.me/${waNumber(a.phone)}`} target="_blank" rel="noopener noreferrer" className={buttonClasses("whatsapp", "md", "w-full px-3")}>
                  <IconWhatsApp size={18} />
                  WhatsApp
                </a>
                <a href={telLink(a.phone)} className={buttonClasses("light", "md", "w-full px-3")}>
                  <IconPhone size={17} />
                  Appeler
                </a>
              </div>
            )}
          </Section>

          <Section title="Adresses enregistrées" count={d.addresses.length}>
            {d.addresses.length ? (
              <ul className="space-y-3">
                {d.addresses.map((ad) => (
                  <li key={ad.id} className="rounded-2xl bg-raised p-3 text-sm">
                    <p className="font-semibold">
                      {ad.label || ad.recipient_name}
                      {ad.is_default && <span className="ms-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs">par défaut</span>}
                    </p>
                    <p className="text-muted">
                      {ad.recipient_name} · {formatMlPhone(ad.phone)}
                    </p>
                    <p className="mt-1 break-words">
                      {ad.address}
                      {ad.city ? `, ${ad.city}` : ""}
                      {ad.zone ? ` (${ad.zone})` : ""}
                    </p>
                    {ad.instructions && <p className="mt-1 text-muted">{ad.instructions}</p>}
                    {ad.lat !== null && ad.lng !== null && (
                      <a href={`https://www.google.com/maps?q=${ad.lat},${ad.lng}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block font-semibold text-accent hover:underline">
                        Ouvrir dans Maps
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              none("Aucune adresse enregistrée.")
            )}
          </Section>

          <Section title="Compte">
            <AccountActions userId={a.user_id} name={name} suspended={suspended} canDelete={staff.role === "owner"} />
          </Section>
        </div>

        <div className="space-y-4">
          <Section title="Commandes" count={d.orders.length}>
            {d.orders.length ? (
              <ul className="divide-y divide-line">
                {d.orders.map((o) => (
                  <li key={o.id}>
                    <Link href={`/admin/commandes/${o.id}`} className="flex items-center gap-3 py-2.5 hover:bg-raised/60">
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{o.number}</span>
                        <span className="block text-sm text-muted">{accountDate.format(new Date(o.created_at))}</span>
                      </span>
                      <span className="shrink-0 text-end">
                        <span className="block font-bold tabular-nums">{formatPrice(o.total)}</span>
                        <StatusBadge status={o.status as OrderStatus} className="mt-1" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              none("Aucune commande.")
            )}
          </Section>

          <Section title="Demandes de réparation" count={d.repairs.length}>
            {d.repairs.length ? (
              <ul className="divide-y divide-line">
                {d.repairs.map((r) => (
                  <li key={r.id}>
                    <Link href={`/admin/reparations/${r.id}`} className="flex items-center gap-3 py-2.5 hover:bg-raised/60">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">
                          {r.number} · {r.device}
                        </span>
                        <span className="block text-sm text-muted">{accountDate.format(new Date(r.created_at))}</span>
                      </span>
                      <RepairStatusBadge status={r.status as RepairStatus} className="shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              none("Aucune demande, ni avec ce compte, ni avec son numéro.")
            )}
          </Section>

          <Section title="Avis" count={d.reviews.length}>
            {d.reviews.length ? (
              <ul className="divide-y divide-line">
                {d.reviews.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{r.product}</span>
                      <span className="block text-muted">
                        <span aria-hidden="true">{"★".repeat(r.rating)}</span>
                        <span className="sr-only">{r.rating} sur 5</span> {r.title && `· ${r.title}`}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-raised px-2 py-0.5 text-xs font-semibold">{reviewStatus[r.status] ?? r.status}</span>
                  </li>
                ))}
              </ul>
            ) : (
              none("Aucun avis.")
            )}
          </Section>
        </div>
      </div>
    </AdminPage>
  );
}
