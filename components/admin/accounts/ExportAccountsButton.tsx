"use client";

import { useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { exportAccounts } from "@/app/admin/(panel)/comptes-clients/actions";
import { useUI } from "@/lib/ui-store";
import { Button } from "@/components/ui/Button";
import { IconSpinner } from "@/components/ui/icons";

/** Export CSV des comptes affichés (mêmes filtres, toutes les pages). Inscrit au journal d'activité. */
export function ExportAccountsButton() {
  const params = useSearchParams();
  const toast = useUI((s) => s.showToast);
  const [pending, startTransition] = useTransition();

  const run = () =>
    startTransition(async () => {
      const res = await exportAccounts({ params: Object.fromEntries(params) });
      if (!res.ok) {
        toast({ title: "Export impossible", text: res.error, tone: "error" });
        return;
      }
      const url = URL.createObjectURL(new Blob([res.data.csv], { type: "text/csv;charset=utf-8" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: res.data.filename });
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: "Export prêt", text: `${res.data.count} compte${res.data.count > 1 ? "s" : ""} dans le fichier CSV.` });
    });

  return (
    <Button variant="light" onClick={run} disabled={pending} className="max-sm:w-full">
      {pending && <IconSpinner size={16} />}
      {pending ? "Export…" : "Exporter (CSV)"}
    </Button>
  );
}
