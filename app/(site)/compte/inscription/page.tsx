import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { googleAuthEnabled } from "@/lib/google-auth";
import { safeNextPath } from "@/lib/safe-path";
import { GoogleButton, OrDivider, SignupForm } from "@/components/account/AuthForms";
import { AuthShell } from "@/components/account/AuthShell";

export const metadata: Metadata = { title: "Créer un compte", robots: { index: false } };

/** Inscription courte : Google, ou nom, e-mail, téléphone, mot de passe et CGV. */
export default function SignupPage({ searchParams }: PageProps<"/compte/inscription">) {
  return (
    <Suspense>
      <Signup searchParams={searchParams} />
    </Suspense>
  );
}

async function Signup({ searchParams }: Pick<PageProps<"/compte/inscription">, "searchParams">) {
  const next = safeNextPath((await searchParams).next, "/compte");
  return (
    <AuthShell
      title="Créer un compte"
      lead="Une minute suffit. Vous suivez ensuite vos commandes et vos réparations depuis votre téléphone."
      footer={
        <>
          Déjà un compte&nbsp;?{" "}
          <Link href={`/compte/connexion?next=${encodeURIComponent(next)}`} className="font-semibold text-accent underline-offset-4 hover:underline relative after:absolute after:-inset-x-1 after:-inset-y-3 after:content-['']">
            Se connecter
          </Link>
        </>
      }
    >
      {/* Google : seulement si activé (GOOGLE_AUTH_ENABLED=1), lu à chaque requête */}
      {googleAuthEnabled() && (
        <>
          <GoogleButton next={next} />
          <OrDivider />
        </>
      )}
      <SignupForm next={next} />
    </AuthShell>
  );
}
