import { siteConfig } from "@/config/site";
import { signOut, signOutEverywhere } from "@/app/admin/actions";
import { Button } from "@/components/ui/Button";
import { FormSection } from "../ui";

const at = new Intl.DateTimeFormat("fr-FR", { weekday: "long", hour: "2-digit", minute: "2-digit", timeZone: siteConfig.timeZone });

/** Mon compte : heure de connexion, fin de session (12 heures, sans prolongation), déconnexion. */
export function SessionCard({ startedAt, expiresAt }: { startedAt: string | null; expiresAt: string | null }) {
  return (
    <FormSection title="Session" description="Pour votre sécurité, une session dure 12 heures au plus. Ensuite : mot de passe et code à 6 chiffres.">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-muted">Connecté depuis</dt>
        <dd className="font-semibold first-letter:uppercase">{startedAt ? at.format(new Date(startedAt)) : "-"}</dd>
        <dt className="text-muted">Fin de la session</dt>
        <dd className="font-semibold first-letter:uppercase">{expiresAt ? at.format(new Date(expiresAt)) : "-"}</dd>
      </dl>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <form action={signOut}>
          <Button type="submit" variant="light" className="w-full sm:w-auto">
            Me déconnecter
          </Button>
        </form>
        <form action={signOutEverywhere}>
          <Button type="submit" variant="ghost" className="w-full text-danger sm:w-auto max-sm:whitespace-normal">
            Déconnecter tous mes appareils
          </Button>
        </form>
      </div>
      <p className="mt-2 text-xs text-muted">« Tous mes appareils » : à utiliser si vous vous êtes connecté sur un téléphone ou un ordinateur qui n&apos;est pas le vôtre.</p>
    </FormSection>
  );
}
