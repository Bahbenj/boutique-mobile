import type { Metadata } from "next";
import { Suspense } from "react";
import { signOut } from "@/app/admin/actions";
import { AuthShell } from "@/components/admin/auth/AuthShell";
import { CodeForm } from "@/components/admin/auth/CodeForm";

export const metadata: Metadata = { title: "Code de connexion" };

/** Connexion, étape 2 : code à 6 chiffres (le proxy n'envoie ici qu'un membre de l'équipe qui a fait le mot de passe). */
export default function AdminCodePage() {
  return (
    <AuthShell
      step="Étape 2 sur 2"
      title="Code de connexion"
      description="Ouvrez votre application d'authentification et tapez le code à 6 chiffres affiché pour l'administration."
    >
      <Suspense fallback={<div className="skeleton h-36 rounded-2xl" aria-hidden="true" />}>
        <CodeForm />
      </Suspense>
      <details className="mt-5 text-sm text-muted">
        <summary className="cursor-pointer font-semibold text-fg">Téléphone perdu ou changé ?</summary>
        <p className="mt-2">
          Utilisez votre second appareil s&apos;il est activé. Sinon, demandez au propriétaire de réinitialiser votre double
          authentification (Paramètres → Équipe) : vous l&apos;activerez à nouveau à la prochaine connexion. Propriétaire : voir la
          procédure « Réinitialiser la double authentification » du guide de mise en ligne.
        </p>
      </details>
      <form action={signOut} className="mt-4">
        <button type="submit" className="min-h-11 text-sm font-semibold text-accent hover:underline">
          Changer de compte
        </button>
      </form>
    </AuthShell>
  );
}
