"use client";

import { useState } from "react";
import { removeMyDevice } from "@/app/admin/mfa-actions";
import { useUI } from "@/lib/ui-store";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { EnrollForm } from "../auth/EnrollForm";
import { StepUpDialog } from "../auth/StepUpDialog";
import { FormSection } from "../ui";

const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Bamako" });

/**
 * Mon compte : appareils de double authentification. Un second appareil (autre
 * téléphone, tablette) évite d'être bloqué si le premier est perdu.
 */
export function MfaDevices({ devices }: { devices: { id: string; name: string; createdAt: string }[] }) {
  const toast = useUI((s) => s.showToast);
  const [adding, setAdding] = useState(false);
  const [toRemove, setToRemove] = useState<{ id: string; name: string } | null>(null);

  return (
    <FormSection
      title="Double authentification"
      description="Le code à 6 chiffres est demandé à chaque connexion. Ajoutez un second appareil : si vous perdez votre téléphone, vous pourrez toujours vous connecter."
    >
      <ul className="divide-y divide-line">
        {devices.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{d.name}</p>
              <p className="text-xs text-muted">Activé le {day.format(new Date(d.createdAt))}</p>
            </div>
            {devices.length > 1 && (
              <button type="button" onClick={() => setToRemove(d)} className="h-11 rounded-full px-3 text-sm font-semibold text-danger hover:bg-danger-soft">
                Retirer
              </button>
            )}
          </li>
        ))}
      </ul>
      {devices.length < 2 && <p className="mt-2 rounded-2xl bg-accent-soft px-4 py-3 text-sm">Un seul appareil : ajoutez-en un second par sécurité.</p>}
      <Button variant="light" onClick={() => setAdding(true)} className="mt-4 max-sm:w-full">
        Ajouter un appareil
      </Button>

      <Modal open={adding} onClose={() => setAdding(false)} title="Ajouter un appareil">
        {adding && (
          <EnrollForm
            deviceName={devices.length ? "Second appareil" : "Téléphone"}
            onDone={() => {
              setAdding(false);
              toast({ title: "Appareil ajouté", text: "Ses codes sont maintenant acceptés à la connexion." });
            }}
          />
        )}
      </Modal>

      <StepUpDialog
        open={toRemove !== null}
        title="Retirer cet appareil ?"
        confirmLabel="Retirer"
        danger
        onClose={() => setToRemove(null)}
        onConfirm={async (code) => {
          if (!toRemove) return null;
          const res = await removeMyDevice({ factorId: toRemove.id, code });
          if (!res.ok) return res.error;
          toast({ title: "Appareil retiré", text: toRemove.name });
          return null;
        }}
      >
        <p>
          Les codes de « {toRemove?.name} » ne seront plus acceptés. Tapez un code d&apos;un de vos appareils pour confirmer.
        </p>
      </StepUpDialog>
    </FormSection>
  );
}
