"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { accountFilterOptions, accountSorts, type AccountFilterKey } from "@/lib/admin/accounts-shared";
import { IconSearch, IconSpinner } from "@/components/ui/icons";

const chevron = {
  backgroundImage:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23a1a9ba' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
};
const select =
  "h-11 w-full min-w-0 appearance-none rounded-full border border-line bg-surface bg-[length:14px] bg-[position:right_0.9rem_center] bg-no-repeat ps-4 pe-9 text-base font-semibold sm:text-sm outline-none focus:border-accent focus:ring-4 focus:ring-accent/25";

/** Recherche, filtres et tri des comptes clients, synchronisés avec l'URL (retour à la page 1 à chaque changement). */
export function AccountFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    startTransition(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  };

  return (
    <div className="space-y-2" role="search">
      <label className="relative block">
        <span className="sr-only">Rechercher un compte par nom, e-mail ou téléphone</span>
        <span className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-muted">{pending ? <IconSpinner size={18} /> : <IconSearch size={18} />}</span>
        <input
          type="search"
          inputMode="search"
          value={q}
          placeholder="Nom, e-mail ou téléphone"
          onChange={(e) => {
            setQ(e.target.value);
            clearTimeout(timer.current);
            const value = e.target.value.trim();
            timer.current = setTimeout(() => update({ q: value || null }), 300);
          }}
          className="h-12 w-full rounded-full border border-line bg-surface ps-11 pe-4 text-[1rem] outline-none placeholder:text-fg/40 focus:border-accent focus:ring-4 focus:ring-accent/25"
        />
      </label>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {(Object.entries(accountFilterOptions) as [AccountFilterKey, (typeof accountFilterOptions)[AccountFilterKey]][]).map(([key, f]) => (
          <select key={key} aria-label={f.label} value={params.get(key) ?? ""} onChange={(e) => update({ [key]: e.target.value || null })} style={chevron} className={select}>
            <option value="">{f.all}</option>
            {Object.entries(f.options).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        ))}
        <select aria-label="Trier par" value={params.get("tri") ?? "recent"} onChange={(e) => update({ tri: e.target.value === "recent" ? null : e.target.value })} style={chevron} className={select}>
          {Object.entries(accountSorts).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
