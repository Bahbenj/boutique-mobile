"use client";

import { useEffect, useState } from "react";
import { telHref } from "@/config/site";
import { t } from "@/i18n";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";
import { IconBag, IconPhone, IconWhatsApp } from "@/components/ui/icons";
import { CartBadge, useCartLabel } from "@/components/cart/CartBadge";
import { useStoreInfo, useWhatsappLink } from "@/components/layout/StoreInfoProvider";

const item =
  "flex h-12 flex-1 items-center justify-center gap-2 rounded-full text-sm font-semibold " +
  "transition-[background-color,transform] duration-200 active:scale-[0.96]";

/**
 * Barre d'actions fixe en bas d'écran (< 768 px) : Appeler, WhatsApp, Panier.
 * Remplace le bouton WhatsApp flottant sur mobile ; s'efface pendant le hero et quand la
 * fiche produit affiche sa barre d'achat (prix et « Ajouter »).
 */
export function MobileActionBar() {
  const waLink = useWhatsappLink();
  const store = useStoreInfo();

  // Clavier ouvert (champ de saisie actif) : la barre remonterait au-dessus du clavier et
  // cacherait le champ ; elle s'efface jusqu'à la fin de la saisie.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const isField = (el: EventTarget | null) =>
      el instanceof HTMLElement && (el.matches("textarea, select, [contenteditable='true']") || (el.matches("input") && !/^(checkbox|radio|button|submit|range|color|file)$/.test((el as HTMLInputElement).type)));
    // Retour différé : toucher « Valider » sous le champ ne doit pas faire réapparaître la
    // barre sous le doigt avant la fin du geste (le clic tomberait sur elle)
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onIn = (e: FocusEvent) => {
      clearTimeout(timer);
      if (isField(e.target)) setTyping(true);
    };
    const onOut = (e: FocusEvent) => {
      clearTimeout(timer);
      if (isField(e.relatedTarget)) return;
      timer = setTimeout(() => setTyping(isField(document.activeElement)), 600);
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, []);
  const hidden = useUI((s) => s.heroActive || s.buyBarActive) || typing;
  const openCart = useUI((s) => s.openCart);
  const cartLabel = useCartLabel(t.actionBar.cart);
  const tab = hidden ? -1 : undefined;

  return (
    <nav
      aria-label={t.actionBar.label}
      aria-hidden={hidden || undefined}
      className={cn(
        "fixed inset-x-3 z-40 md:hidden",
        "bottom-[max(0.75rem,env(safe-area-inset-bottom))]",
        "transition-[transform,opacity] duration-300 ease-out-expo",
        hidden && "pointer-events-none translate-y-[150%] opacity-0",
      )}
    >
      <div className="mx-auto flex max-w-md gap-1.5 rounded-full bg-surface/85 p-1.5 shadow-pill ring-1 ring-fg/5 backdrop-blur-xl backdrop-saturate-150 supports-[not(backdrop-filter:blur(0))]:bg-surface">
        <a href={telHref(store.phone)} tabIndex={tab} className={cn(item, "text-fg hover:bg-fg/5")}>
          <IconPhone size={18} />
          {t.actionBar.call}
        </a>
        <a
          href={waLink(t.whatsapp.greeting)}
          target="_blank"
          rel="noopener noreferrer"
          tabIndex={tab}
          className={cn(item, "bg-whatsapp text-[#0b3d1f] hover:brightness-95")}
        >
          <IconWhatsApp size={20} />
          {t.actionBar.whatsapp}
        </a>
        <button type="button" onClick={openCart} tabIndex={tab} aria-label={cartLabel} className={cn(item, "bg-accent text-on-accent hover:bg-accent-hover")}>
          <span className="relative">
            <IconBag size={19} />
            <CartBadge className="absolute -end-2.5 -top-2 ring-2 ring-fg" />
          </span>
          {t.actionBar.cart}
        </button>
      </div>
    </nav>
  );
}
