import type { Metadata } from "next";
import { Suspense } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { LoginForm } from "@/components/admin/LoginForm";
import { AuthShell } from "@/components/admin/auth/AuthShell";

export const metadata: Metadata = { title: "Connexion" };

const notices: Record<string, string> = {
  fin: "Votre session de 12 heures est terminée. Reconnectez-vous : votre formulaire en cours a été gardé sur cet appareil.",
  deconnecte: "Session fermée sur tous vos appareils. Reconnectez-vous.",
  base: "La base de données n'est pas à jour : l'administration reste fermée. Exécutez supabase/all-in-one.sql dans Supabase (SQL Editor).",
};

/** Connexion, étape 1 : e-mail et mot de passe (étape 2 : code à 6 chiffres). */
export default function AdminLoginPage({ searchParams }: PageProps<"/admin/login">) {
  return (
    <AuthShell step="Étape 1 sur 2" title="Administration" description="Connectez-vous pour gérer la boutique.">
      <Suspense fallback={null}>
        <Notice searchParams={searchParams} />
      </Suspense>
      {isSupabaseConfigured ? (
        <Suspense fallback={<div className="skeleton h-56 rounded-2xl" aria-hidden="true" />}>
          <LoginForm />
        </Suspense>
      ) : (
        <div role="status" className="rounded-2xl bg-accent-soft p-4 text-sm leading-relaxed">
          <p className="font-bold">Supabase n&apos;est pas encore configuré.</p>
          <p className="mt-1">
            Copiez <code className="font-semibold">.env.example</code> en <code className="font-semibold">.env.local</code>, renseignez
            l&apos;URL et les clés du projet, puis redémarrez le serveur.
          </p>
        </div>
      )}
    </AuthShell>
  );
}

async function Notice({ searchParams }: { searchParams: PageProps<"/admin/login">["searchParams"] }) {
  const sp = await searchParams;
  const key = ["fin", "deconnecte", "base"].find((k) => sp[k] !== undefined || sp.erreur === k);
  if (!key) return null;
  return (
    <p role="status" className="mb-4 rounded-2xl bg-accent-soft px-4 py-3 text-sm">
      {notices[key]}
    </p>
  );
}
