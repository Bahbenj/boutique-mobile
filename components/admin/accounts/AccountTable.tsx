import Link from "next/link";
import { accountDate, type AccountRow } from "@/lib/admin/accounts-shared";
import { formatMlPhone } from "@/lib/phone";
import { cn, formatPrice } from "@/lib/utils";

const dash = <span className="text-muted">-</span>;

function Pills({ a }: { a: AccountRow }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      <span className="rounded-full bg-raised px-2 py-0.5 text-xs font-semibold">{a.provider === "google" ? "Google" : "E-mail"}</span>
      {a.emailConfirmed ? (
        <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold">Confirmé</span>
      ) : (
        <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">Non confirmé</span>
      )}
      {a.suspended && <span className="rounded-full bg-fg px-2 py-0.5 text-xs font-semibold text-canvas">Suspendu</span>}
    </span>
  );
}

/** Comptes clients : cartes sur mobile (360 px), tableau sur ordinateur. Chaque ligne ouvre la fiche. */
export function AccountTable({ rows }: { rows: AccountRow[] }) {
  return (
    <>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:hidden">
        {rows.map((a) => (
          <li key={a.userId}>
            <Link href={`/admin/comptes-clients/${a.userId}`} className={cn("block rounded-card bg-surface p-4 shadow-soft hover:ring-1 hover:ring-line", a.suspended && "opacity-80")}>
              <p className="line-clamp-2 font-bold break-words">{a.fullName || "Nom non renseigné"}</p>
              <p className="truncate text-sm text-muted">{a.email}</p>
              <p className="text-sm text-muted tabular-nums">{a.phone ? formatMlPhone(a.phone) : "Téléphone à compléter"}</p>
              <div className="mt-2">
                <Pills a={a} />
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-line pt-3 text-sm">
                <dt className="text-muted">Commandes</dt>
                <dd className="text-end font-semibold tabular-nums">
                  {a.ordersCount} · {formatPrice(a.totalSpent)}
                </dd>
                <dt className="text-muted">Inscrit le</dt>
                <dd className="text-end">{accountDate.format(new Date(a.createdAt))}</dd>
                <dt className="text-muted">Connexion</dt>
                <dd className="text-end">{a.lastSignIn ? accountDate.format(new Date(a.lastSignIn)) : "jamais"}</dd>
              </dl>
            </Link>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto rounded-card bg-surface shadow-soft lg:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Comptes clients</caption>
          <thead className="border-b border-line text-start text-xs text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 text-start font-semibold">Client</th>
              <th scope="col" className="px-3 py-3 text-start font-semibold">Téléphone</th>
              <th scope="col" className="px-3 py-3 text-start font-semibold">Compte</th>
              <th scope="col" className="hidden px-3 py-3 text-start font-semibold xl:table-cell">Inscrit le</th>
              <th scope="col" className="hidden px-3 py-3 text-start font-semibold xl:table-cell">Connexion</th>
              <th scope="col" className="px-3 py-3 text-end font-semibold">Commandes</th>
              <th scope="col" className="px-4 py-3 text-end font-semibold">Dépensé</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((a) => (
              <tr key={a.userId} className={cn("hover:bg-raised/60", a.suspended && "opacity-80")}>
                <td className="px-4 py-3">
                  {/* Largeur bornée sur le lien : max-width est ignoré sur une cellule de tableau */}
                  <Link href={`/admin/comptes-clients/${a.userId}`} className="block max-w-44 font-semibold hover:underline xl:max-w-56">
                    <span className="block truncate">{a.fullName || "Nom non renseigné"}</span>
                    <span className="block truncate font-normal text-muted">{a.email}</span>
                  </Link>
                </td>
                <td className="px-3 py-3 whitespace-nowrap tabular-nums">{a.phone ? formatMlPhone(a.phone) : dash}</td>
                <td className="px-3 py-3">
                  <Pills a={a} />
                </td>
                <td className="hidden px-3 py-3 whitespace-nowrap xl:table-cell">{accountDate.format(new Date(a.createdAt))}</td>
                <td className="hidden px-3 py-3 whitespace-nowrap xl:table-cell">{a.lastSignIn ? accountDate.format(new Date(a.lastSignIn)) : dash}</td>
                <td className="px-3 py-3 text-end tabular-nums">{a.ordersCount}</td>
                <td className="px-4 py-3 text-end font-semibold whitespace-nowrap tabular-nums">{formatPrice(a.totalSpent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
