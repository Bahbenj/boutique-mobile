"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteAccount, setAccountSuspended } from "@/app/admin/(panel)/comptes-clients/actions";
import { useUI } from "@/lib/ui-store";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { ConfirmDialog } from "@/components/admin/ui";
import { StepUpDialog } from "@/components/admin/auth/StepUpDialog";

/**
 * Suspendre / réactiver (propriétaire et gérant) et supprimer définitivement
 * (propriétaire seul, avec un nouveau code à 6 chiffres), chacun après
 * confirmation. La base journalise tout.
 */
export function AccountActions({ userId, name, suspended, canDelete }: { userId: string; name: string; suspended: boolean; canDelete: boolean }) {
  const router = useRouter();
  const toast = useUI((s) => s.showToast);
  const [pending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<null | "suspend" | "delete">(null);
  const [reason, setReason] = useState("");
  const [confirmText, setConfirmText] = useState("");

  const toggle = (suspend: boolean) =>
    startTransition(async () => {
      const res = await setAccountSuspended({ userId, suspend, reason: suspend ? reason : undefined });
      if (!res.ok) {
        toast({ title: "Pas enregistré", text: res.error, tone: "error" });
        return;
      }
      setDialog(null);
      setReason("");
      toast({
        title: suspend ? "Compte suspendu" : "Compte réactivé",
        text: suspend ? `${name} est déconnecté et ne peut plus se connecter.` : `${name} peut de nouveau se connecter.`,
        action: { label: "Annuler", onClick: () => toggle(!suspend) },
      });
    });

  const remove = async (code: string) => {
    if (confirmText.trim().toUpperCase() !== "SUPPRIMER") return "Tapez SUPPRIMER pour confirmer.";
    const res = await deleteAccount({ userId, code });
    if (!res.ok) return res.error;
    toast({ title: "Compte supprimé", text: "Ses commandes restent dans la liste des commandes, sans compte rattaché." });
    router.replace("/admin/comptes-clients");
    return null;
  };

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
      {suspended ? (
        <Button variant="blue" onClick={() => toggle(false)} disabled={pending} className="max-sm:w-full">
          Réactiver le compte
        </Button>
      ) : (
        <Button variant="light" onClick={() => setDialog("suspend")} disabled={pending} className="max-sm:w-full">
          Suspendre le compte
        </Button>
      )}
      {canDelete && (
        <Button variant="ghost" onClick={() => setDialog("delete")} disabled={pending} className="text-danger max-sm:w-full">
          Supprimer définitivement
        </Button>
      )}

      <ConfirmDialog
        open={dialog === "suspend"}
        title="Suspendre ce compte ?"
        confirmLabel="Suspendre"
        pendingLabel="Suspension…"
        pending={pending}
        onConfirm={() => toggle(true)}
        onClose={() => setDialog(null)}
      >
        <p>
          {name} sera déconnecté de tous ses appareils et ne pourra plus se connecter, commander ni écrire d&apos;avis. Ses commandes restent
          visibles. Vous pourrez le réactiver à tout moment.
        </p>
        <Field label="Motif (facultatif, visible par l'équipe)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} className="mt-4" />
      </ConfirmDialog>

      <StepUpDialog
        open={dialog === "delete"}
        title="Supprimer définitivement ?"
        confirmLabel="Supprimer le compte"
        danger
        canConfirm={confirmText.trim().toUpperCase() === "SUPPRIMER"}
        onConfirm={remove}
        onClose={() => setDialog(null)}
      >
        <p>
          Le compte de {name}, ses adresses et ses avis seront effacés. Ses commandes et réparations sont gardées pour la comptabilité,
          sans compte rattaché. Cette action est irréversible.
        </p>
        <Field label="Tapez SUPPRIMER pour confirmer" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" className="mt-4" />
      </StepUpDialog>
    </div>
  );
}
