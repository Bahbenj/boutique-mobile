"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { confirmEnrollment, startEnrollment } from "@/app/admin/mfa-actions";
import { Button } from "@/components/ui/Button";
import { IconCopy, IconSpinner } from "@/components/ui/icons";
import { CodeInput } from "./CodeInput";

export type EnrollStarted = { factorId: string; qr: string; secret: string; name: string };

/**
 * Activation d'un appareil : QR code à scanner (ou clé à saisir à la main), puis
 * premier code pour confirmer. `first` : première connexion (ouvre l'admin
 * ensuite) ; sinon appareil supplémentaire depuis Mon compte (`onDone`).
 * `initial` : activation déjà commencée (aperçu), sinon commencée à l'affichage.
 */
export function EnrollForm({ first, deviceName, onDone, initial }: { first?: boolean; deviceName?: string; onDone?: () => void; initial?: EnrollStarted }) {
  const next = useSearchParams().get("next") ?? "";
  const [started, setStarted] = useState<EnrollStarted | null>(initial ?? null);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();
  const once = useRef(false);

  const begin = () =>
    startTransition(async () => {
      setError(undefined);
      const res = await startEnrollment(deviceName);
      if (res.ok) setStarted(res.data);
      else setError(res.error);
    });

  useEffect(() => {
    if (once.current || initial) return;
    once.current = true;
    begin();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule activation par affichage
  }, []);

  const confirm = (formData: FormData) =>
    startTransition(async () => {
      if (!started) return;
      const res = await confirmEnrollment({ factorId: started.factorId, code: String(formData.get("code") ?? ""), next });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onDone?.();
    });

  if (!started) {
    return error ? (
      <div className="space-y-3">
        <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
          {error}
        </p>
        <Button onClick={begin} disabled={pending} className="w-full">
          Réessayer
        </Button>
      </div>
    ) : (
      <div className="skeleton h-72 rounded-2xl" aria-busy="true">
        <span className="sr-only" role="status">
          Préparation du QR code…
        </span>
      </div>
    );
  }

  const groups = started.secret.match(/.{1,4}/g)?.join(" ") ?? started.secret;
  return (
    <div className="space-y-5">
      <ol className="space-y-4 text-sm">
        <li>
          <p className="font-semibold">1. Installez une application d&apos;authentification gratuite</p>
          <p className="mt-0.5 text-muted">Google Authenticator, Microsoft Authenticator ou 2FAS (Play Store ou App Store).</p>
        </li>
        <li>
          <p className="font-semibold">2. Dans l&apos;application, touchez « + » puis scannez ce QR code</p>
          {/* QR code fourni par Supabase (image SVG en data:) : fond blanc pour la lecture */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={started.qr} alt="QR code à scanner avec l'application d'authentification" width={184} height={184} className="mx-auto mt-3 rounded-2xl bg-white p-2" />
          <p className="mt-3 text-muted">Ou saisissez cette clé à la main (« Saisir une clé ») :</p>
          <div className="mt-1.5 flex items-center gap-2 rounded-2xl bg-raised px-3 py-2">
            <code data-testid="mfa-secret" className="min-w-0 flex-1 font-mono text-sm break-all">
              {groups}
            </code>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(started.secret).then(() => setCopied(true))}
              className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-fg/5"
              aria-label={copied ? "Clé copiée" : "Copier la clé"}
            >
              <IconCopy size={18} />
            </button>
          </div>
        </li>
        <li>
          <p className="font-semibold">3. Tapez le code à 6 chiffres affiché par l&apos;application</p>
        </li>
      </ol>
      <form action={confirm} className="space-y-4">
        <CodeInput error={error} />
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending && <IconSpinner size={18} />}
          {pending ? "Vérification…" : first ? "Activer et continuer" : "Activer cet appareil"}
        </Button>
      </form>
    </div>
  );
}
