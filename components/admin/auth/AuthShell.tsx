import type { ReactNode } from "react";
import { siteConfig } from "@/config/site";
import { IconLock } from "@/components/ui/icons";

/** Gabarit des écrans de connexion de l'admin (mot de passe, code, activation). */
export function AuthShell({ title, description, step, children, wide }: { title: string; description: ReactNode; step?: string; children: ReactNode; wide?: boolean }) {
  return (
    <main id="contenu" className="grid flex-1 place-items-center px-4 py-10">
      <div className={wide ? "w-full max-w-md" : "w-full max-w-sm"}>
        <div className="mb-6 flex items-center gap-2 font-extrabold tracking-tight">
          <span aria-hidden="true" className="hex grid h-9 w-8 place-items-center bg-gradient-to-b from-gold-hover to-gold text-[0.75rem] text-on-gold">
            {siteConfig.shortName}
          </span>
          {siteConfig.name}
        </div>
        <div className="rounded-card-lg bg-surface p-5 shadow-soft sm:p-8">
          <span className="grid size-11 place-items-center rounded-full bg-accent-soft">
            <IconLock size={20} />
          </span>
          {step && <p className="mt-4 text-xs font-semibold tracking-wide text-muted">{step}</p>}
          <h1 className={step ? "mt-1 text-3xl font-extrabold" : "mt-4 text-3xl font-extrabold"}>{title}</h1>
          <div className="mt-1.5 text-sm text-muted">{description}</div>
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </main>
  );
}
