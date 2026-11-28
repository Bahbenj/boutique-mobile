"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { IconSpinner } from "@/components/ui/icons";
import { Modal } from "@/components/ui/Modal";
import { CodeInput } from "./CodeInput";

/**
 * Action très sensible (suppression d'un compte, export complet, rôle,
 * réinitialisation) : un NOUVEAU code à 6 chiffres est demandé, même si la
 * session est valide. `onConfirm` reçoit le code et renvoie un message d'erreur, ou null.
 */
export function StepUpDialog({
  open,
  title,
  children,
  confirmLabel,
  danger,
  canConfirm = true,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  canConfirm?: boolean;
  onConfirm: (code: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const close = () => {
    setError(undefined);
    onClose();
  };
  const submit = (formData: FormData) =>
    startTransition(async () => {
      const message = await onConfirm(String(formData.get("code") ?? ""));
      if (message) setError(message);
      else close();
    });

  return (
    <Modal open={open} onClose={close} title={title}>
      <form action={submit} className="space-y-4">
        {children && <div className="text-[0.9375rem] leading-relaxed text-muted">{children}</div>}
        <CodeInput label="Nouveau code à 6 chiffres (application d'authentification)" error={error} autoFocus />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="light" className="ring-1 ring-line" onClick={close}>
            Annuler
          </Button>
          <Button type="submit" disabled={pending || !canConfirm} className={danger ? "bg-danger text-canvas hover:brightness-110" : undefined}>
            {pending && <IconSpinner size={16} />}
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
