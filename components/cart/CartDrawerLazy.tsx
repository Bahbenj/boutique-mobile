"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type ComponentProps } from "react";
import { useUI } from "@/lib/ui-store";

// Le tiroir (panier, code promo, quantités) n'est jamais visible à l'arrivée : son code
// est chargé quand le navigateur est libre, ou tout de suite si le panier s'ouvre avant.
const CartDrawer = dynamic(() => import("./CartDrawer").then((mod) => mod.CartDrawer), { ssr: false });

export function CartDrawerLazy(props: ComponentProps<typeof CartDrawer>) {
  const open = useUI((s) => s.cartOpen);
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(() => setIdle(true), { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(() => setIdle(true), 2500);
    return () => clearTimeout(id);
  }, []);

  return idle || open ? <CartDrawer {...props} /> : null;
}
