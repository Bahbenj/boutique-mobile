"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, m } from "motion/react";
import { Suspense, useEffect, useState } from "react";
import { t } from "@/i18n";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";
import { buttonClasses } from "@/components/ui/Button";
import { CartBadge, useCartLabel } from "@/components/cart/CartBadge";
import { IconBag, IconClose, IconMenu, IconUser } from "@/components/ui/icons";
import { Logo } from "./Logo";
import { navLinks } from "./nav-links";
import { MAINTENANCE_TITLE, type Announcement, type Maintenance } from "@/lib/store-info";

/**
 * Navbar pilule flottante, fixe, fond clair translucide flouté. Au-dessus, le
 * bandeau d'annonce réglé dans l'admin (Paramètres → Bandeau), sur une ligne.
 */
/**
 * Adresse de la page, lue sous <Suspense> : usePathname() hors Suspense bloque le
 * pré-rendu des routes à paramètre (/produit/[slug]) et faisait répondre 500 à toutes
 * les fiches quand Next en régénérait la coquille. La barre reste dans la page
 * pré-rendue ; le lien actif s'allume après le chargement.
 */
function PathnameSync({ onChange }: { onChange: (path: string) => void }) {
  const pathname = usePathname();
  useEffect(() => onChange(pathname), [pathname, onChange]);
  return null;
}

export function Navbar({ announcement = null, maintenance = null, demo = false }: { announcement?: Announcement | null; maintenance?: Maintenance | null; demo?: boolean }) {
  const [pathname, setPathname] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  const openCart = useUI((s) => s.openCart);
  const cartLabel = useCartLabel(t.nav.cart);

  // Ferme le menu mobile à chaque navigation
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setMenuOpen(false);
  }

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const isActive = (href: string) => !href.includes("#") && pathname.startsWith(href);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:pt-4">
      <Suspense fallback={null}>
        <PathnameSync onChange={setPathname} />
      </Suspense>
      {/* Boutique fermée : ce message remplace le bandeau d'annonce */}
      {maintenance ? (
        <p role="status" className="pointer-events-auto mx-auto mb-1.5 flex h-7 max-w-5xl items-center justify-center truncate rounded-full bg-accent px-4 text-center text-xs font-semibold text-on-accent shadow-soft sm:text-sm">
          <span className="truncate">
            {MAINTENANCE_TITLE}
            {maintenance.message && ` · ${maintenance.message}`}
          </span>
        </p>
      ) : (
        announcement && <AnnouncementBar {...announcement} />
      )}
      <nav
        aria-label="Navigation principale"
        className={cn(
          "pointer-events-auto relative mx-auto max-w-5xl rounded-[1.75rem] bg-surface/75 shadow-pill ring-1 ring-fg/5",
          "backdrop-blur-xl backdrop-saturate-150 supports-[not(backdrop-filter:blur(0))]:bg-surface",
        )}
      >
        {/* Démo (NEXT_PUBLIC_DEMO_BANNER=1) : pastille discrète posée sur la barre, sans décaler la page ;
            sur mobile, courte et à droite, sous les boutons (jamais sur le logo) */}
        {demo && (
          <p className="pointer-events-none absolute end-3 -bottom-2 z-10 rounded-full bg-raised px-2.5 py-0.5 text-[0.625rem] leading-4 font-semibold whitespace-nowrap text-muted ring-1 ring-line sm:end-auto sm:left-1/2 sm:-translate-x-1/2">
            <span className="sm:hidden">Démonstration</span>
            <span className="max-sm:hidden">Version de démonstration · contenus provisoires</span>
          </p>
        )}
        <div className="flex h-14 items-center gap-2 ps-4 pe-2 sm:h-16 sm:ps-5">
          <Logo className="me-auto" priority />

          {/* Liens desktop */}
          <ul className="hidden items-center gap-1 lg:flex">
            {navLinks.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={isActive(l.href) ? "page" : undefined}
                  className={cn(
                    "rounded-full px-3.5 py-2 text-sm font-medium text-fg/70 transition-colors hover:bg-fg/5 hover:text-fg",
                    isActive(l.href) && "bg-fg/8 text-fg underline decoration-gold decoration-2 underline-offset-[6px]",
                  )}
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>

          <div className="ms-auto flex items-center gap-1 lg:ms-3">
            <Link
              href="/compte"
              className="hidden h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-fg/80 transition-colors hover:bg-fg/5 hover:text-fg sm:flex"
            >
              <IconUser size={18} />
              {t.nav.account}
            </Link>

            <button
              type="button"
              onClick={openCart}
              className="relative grid size-11 place-items-center rounded-full text-fg transition-colors hover:bg-fg/5"
              aria-label={cartLabel}
            >
              <IconBag size={20} />
              <CartBadge className="absolute -end-0.5 -top-0.5 ring-2 ring-surface" />
            </button>

            <div className="hidden sm:block">
              <Link href="/boutique" className={buttonClasses("primary", "sm", "h-10 px-5")}>
                {t.nav.cta}
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label={menuOpen ? t.nav.close : t.nav.menu}
              className="grid size-11 place-items-center rounded-full bg-raised text-fg ring-1 ring-fg/10 lg:hidden"
            >
              {menuOpen ? <IconClose size={18} /> : <IconMenu size={18} />}
            </button>
          </div>
        </div>

        {/* Menu mobile : la pilule s'agrandit vers le bas */}
        <AnimatePresence initial={false}>
          {menuOpen && (
            <m.div
              id="mobile-menu"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden lg:hidden"
            >
              <ul className="space-y-1 px-3 pb-2">
                {navLinks.map((l) => (
                  <li key={l.href}>
                    <Link
                      href={l.href}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center justify-between rounded-2xl px-3 py-3 text-lg font-bold tracking-tight text-fg hover:bg-fg/5"
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="grid grid-cols-2 gap-2 border-t border-fg/8 p-3">
                <Link href="/compte" onClick={() => setMenuOpen(false)} className={buttonClasses("light", "md", "ring-1 ring-fg/10")}>
                  <IconUser size={18} />
                  {t.nav.account}
                </Link>
                <Link href="/boutique" className={buttonClasses("primary", "md")}>
                  {t.nav.cta}
                </Link>
              </div>
            </m.div>
          )}
        </AnimatePresence>
      </nav>
    </header>
  );
}

function AnnouncementBar({ text, link }: Announcement) {
  const cls =
    "pointer-events-auto mx-auto mb-1.5 flex h-7 max-w-5xl items-center justify-center gap-1.5 truncate rounded-full bg-gold px-4 text-center text-xs font-semibold text-on-gold shadow-soft sm:text-sm";
  if (!link) return <p className={cls}>{text}</p>;
  const external = link.startsWith("http");
  return external ? (
    <a href={link} target="_blank" rel="noopener noreferrer" className={cls}>
      <span className="truncate">{text}</span>
      <span aria-hidden="true">→</span>
    </a>
  ) : (
    <Link href={link} className={cls}>
      <span className="truncate">{text}</span>
      <span aria-hidden="true">→</span>
    </Link>
  );
}
