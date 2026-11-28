import type { Metadata } from "next";
import { Suspense } from "react";
import { signOut } from "@/app/admin/actions";
import { AuthShell } from "@/components/admin/auth/AuthShell";
import { EnrollForm } from "@/components/admin/auth/EnrollForm";

export const metadata: Metadata = { title: "Activer la double authentification" };

/**
 * Première connexion d'un membre de l'équipe : activation obligatoire de la
 * double authentification avant tout accès (le proxy y renvoie tant qu'aucun
 * appareil n'est activé).
 */
export default function AdminActivationPage() {
  return (
    <AuthShell
      wide
      step="Première connexion"
      title="Protégez votre accès"
      description="L'administration exige un code à 6 chiffres en plus du mot de passe. Activez-le maintenant : 2 minutes, une seule fois."
    >
      <Suspense fallback={<div className="skeleton h-72 rounded-2xl" aria-hidden="true" />}>
        <EnrollForm first />
      </Suspense>
      <form action={signOut} className="mt-4">
        <button type="submit" className="min-h-11 text-sm font-semibold text-accent hover:underline">
          Plus tard (se déconnecter)
        </button>
      </form>
    </AuthShell>
  );
}
