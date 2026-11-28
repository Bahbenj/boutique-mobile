import { Suspense } from "react";
import { siteConfig } from "@/config/site";
import Link from "next/link";
import { getStaff, requireStaff } from "@/lib/auth";
import { MAINTENANCE_TITLE } from "@/lib/store-info";
import { getStoreSettings } from "@/lib/storefront";
import { AccountMenu } from "@/components/admin/AccountMenu";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminPageSkeleton } from "@/components/admin/AdminPage";
import { SessionTimer } from "@/components/admin/SessionTimer";
import { Toaster } from "@/components/layout/Toaster";

/**
 * Coque de l'admin. Le contenu n'est rendu qu'après requireStaff() (sous
 * <Suspense> : la session est lue à la requête, Cache Components oblige).
 */
export default function AdminPanelLayout({ children }: LayoutProps<"/admin">) {
  const account = (
    <Suspense fallback={null}>
      <AccountMenu />
    </Suspense>
  );
  return (
    <div data-admin-shell className="flex min-h-svh flex-1">
      {/* Sections selon le rôle (vendeur : commandes, réparations, stock), lu à la requête */}
      <Suspense fallback={<AdminNav account={account} />}>
        <RoleNav account={account} />
      </Suspense>
      <div className="min-w-0 flex-1">
        {/* Barre du haut (mobile) */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-canvas/90 px-4 backdrop-blur-xl lg:hidden">
          <span aria-hidden="true" className="hex grid h-9 w-8 place-items-center bg-gradient-to-b from-gold-hover to-gold text-on-gold text-[0.7rem] font-extrabold">
            {siteConfig.shortName}
          </span>
          <span className="flex-1 truncate font-extrabold tracking-tight">Administration</span>
          <Suspense fallback={null}>
            <AccountMenu compact />
          </Suspense>
        </header>
        <main id="contenu" className="px-4 pt-5 pb-28 sm:px-6 lg:px-10 lg:pt-10 lg:pb-12">
          <Suspense fallback={<AdminPageSkeleton />}>
            <AdminGate>{children}</AdminGate>
          </Suspense>
        </main>
      </div>
      <Toaster />
    </div>
  );
}

async function RoleNav({ account }: { account: React.ReactNode }) {
  const staff = await getStaff();
  return <AdminNav account={account} role={staff?.role ?? null} />;
}

async function AdminGate({ children }: { children: React.ReactNode }) {
  const [staff, { maintenance }] = await Promise.all([requireStaff(), getStoreSettings()]);
  return (
    <>
      {/* Session de 12 heures : rappel 15 minutes avant, brouillon local, retour à la connexion */}
      <div className="mx-auto w-full max-w-6xl">
        <SessionTimer expiresAt={staff.sessionExpiresAt} />
        {/* Mode maintenance : rappel permanent, pour ne pas oublier de rouvrir */}
        {maintenance && (
          <p role="status" className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card bg-accent-soft px-4 py-3 text-sm ring-1 ring-accent/30">
            <span className="font-semibold">{MAINTENANCE_TITLE} : les commandes du site sont bloquées.</span>
            {staff.role !== "seller" && (
              <Link href="/admin/parametres#maintenance" className="min-h-11 content-center font-semibold text-accent underline-offset-4 hover:underline">
                Rouvrir la boutique
              </Link>
            )}
          </p>
        )}
      </div>
      {children}
    </>
  );
}
