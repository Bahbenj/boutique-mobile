"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { exportAccounts } from "@/app/admin/(panel)/comptes-clients/actions";
import { useUI } from "@/lib/ui-store";
import { Button } from "@/components/ui/Button";
import { StepUpDialog } from "@/components/admin/auth/StepUpDialog";

/**
 * Export CSV des comptes affichés (mêmes filtres, toutes les pages). Données
 * personnelles : un nouveau code à 6 chiffres est demandé ; l'export est inscrit
 * au journal d'activité.
 */
export function ExportAccountsButton() {
  const params = useSearchParams();
  const toast = useUI((s) => s.showToast);
  const [open, setOpen] = useState(false);

  const run = async (code: string) => {
    const res = await exportAccounts({ params: Object.fromEntries(params), code });
    if (!res.ok) return res.error;
    const url = URL.createObjectURL(new Blob([res.data.csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: res.data.filename });
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Export prêt", text: `${res.data.count} compte${res.data.count > 1 ? "s" : ""} dans le fichier CSV.` });
    return null;
  };

  return (
    <>
      <Button variant="light" onClick={() => setOpen(true)} className="max-sm:w-full">
        Exporter (CSV)
      </Button>
      <StepUpDialog open={open} title="Exporter les comptes" confirmLabel="Exporter" onConfirm={run} onClose={() => setOpen(false)}>
        <p>
          Le fichier contient des données personnelles (noms, e-mails, téléphones) : gardez-le pour vous et supprimez-le après usage.
          L&apos;export est inscrit au journal d&apos;activité.
        </p>
      </StepUpDialog>
    </>
  );
}
