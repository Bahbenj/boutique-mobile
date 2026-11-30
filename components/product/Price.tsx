import { t } from "@/i18n";
import { cn, formatPrice } from "@/lib/utils";

/** Prix + ancien prix barré. `from` préfixe « dès » (plusieurs capacités). */
export function Price({
  price,
  oldPrice,
  from = false,
  onRequest = false,
  size = "md",
  className,
}: {
  price: number;
  oldPrice?: number;
  from?: boolean;
  /** Prix sur demande : aucun montant affiché. */
  onRequest?: boolean;
  size?: "md" | "lg";
  className?: string;
}) {
  const promo = oldPrice && oldPrice > price;
  if (onRequest)
    return (
      <p className={cn("font-bold", size === "lg" ? "text-2xl tracking-tight" : "text-base", className)}>{t.product.priceOnRequest}</p>
    );
  return (
    <p className={cn("flex flex-wrap items-baseline gap-x-2", className)}>
      {from && <span className="text-xs font-medium text-muted">{t.product.from}</span>}
      <span className={cn("font-bold tabular-nums", size === "lg" ? "text-3xl tracking-tight" : "text-base")}>
        {formatPrice(price)}
      </span>
      {promo && (
        <s className={cn("text-muted tabular-nums", size === "lg" ? "text-lg" : "text-sm")}>
          <span className="sr-only">au lieu de </span>
          {formatPrice(oldPrice)}
        </s>
      )}
    </p>
  );
}
