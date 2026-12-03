"use client";

import { SafeImage } from "@/components/ui/SafeImage";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import type { PaymentMethod } from "@/config/site";
import { t } from "@/i18n";
import { cartSubtotal, useCart } from "@/lib/cart-store";
import { codeDiscount } from "@/lib/promo-shared";
import { PromoCodeField } from "@/components/cart/PromoCodeField";
import { money, newEventId, track } from "@/lib/meta-pixel";
import { deliveryFee, orderWhatsappMessage, type DeliveryMode } from "@/lib/order";
import { placeOrder, type PlaceOrderResult } from "@/app/(site)/commande/actions";
import { normalizeMlPhone, phoneHint, phonePlaceholder } from "@/lib/phone";
import type { CheckoutSettings } from "@/lib/storefront";
import { useMounted } from "@/lib/use-mounted";
import { cn, formatPrice } from "@/lib/utils";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Field, SelectField, TextareaField } from "@/components/ui/Field";
import { IconCash, IconCheck, IconSpinner, IconWhatsApp } from "@/components/ui/icons";
import { Turnstile } from "@/components/ui/Turnstile";
import { useWhatsappLink } from "@/components/layout/StoreInfoProvider";
import { LocateButton } from "@/components/account/AddressBook";
import { MAX_ADDRESSES, type SavedAddress } from "@/lib/customer-addresses";
import { formatMlPhone } from "@/lib/phone";
import { useGeolocation } from "@/lib/use-geolocation";

type Errors = Partial<Record<"name" | "phone" | "region" | "city" | "address", string>>;

/**
 * Formulaire de commande. Envoie le récapitulatif sur WhatsApp.
 * Zones, frais, retrait et modes de paiement viennent des réglages de
 * l'admin (lib/storefront.ts), avec repli sur config/site.ts.
 * La commande est d'abord enregistrée côté serveur (placeOrder → place_order :
 * prix, frais de zone et paiement recalculés en base), puis envoyée sur WhatsApp.
 */
/** Coordonnées du client connecté (profil), pour pré-remplir le formulaire. */
export type CheckoutProfile = { fullName: string; phone: string; email: string; zoneId: string | null; city: string; address: string };

export function CheckoutForm({
  settings,
  profile = null,
  addresses = [],
}: {
  settings: CheckoutSettings;
  profile?: CheckoutProfile | null;
  /** Carnet d'adresses du client (la principale en premier) ; vide = formulaire comme avant. */
  addresses?: SavedAddress[];
}) {
  const waLink = useWhatsappLink();

  const { zones, payments, freeFrom, pickup } = settings;
  const mounted = useMounted();
  const router = useRouter();
  const { items, clear, promo } = useCart();
  const [mode, setMode] = useState<DeliveryMode>(zones.length || !pickup.enabled ? "home" : "pickup");
  // Adresse du carnet choisie en un clic ; « new » = saisie libre (pré-remplie par le profil, comme avant)
  const usable = addresses.filter((a) => settings.zones.some((z) => z.id === a.zoneId));
  const [addressId, setAddressId] = useState(usable[0]?.id ?? "new");
  const chosen = usable.find((a) => a.id === addressId) ?? null;
  const pre = chosen
    ? { fullName: chosen.recipientName, phone: formatMlPhone(chosen.phone), city: chosen.city, address: chosen.address, instructions: chosen.instructions }
    : { fullName: profile?.fullName ?? "", phone: profile?.phone ?? "", city: profile?.city ?? "", address: profile?.address ?? "", instructions: "" };
  const geo = useGeolocation(chosen?.lat != null && chosen.lng != null ? { lat: chosen.lat, lng: chosen.lng } : null);
  const [addressLabel, setAddressLabel] = useState("");
  const initialZone = chosen?.zoneId ?? profile?.zoneId;
  const [zoneId, setZoneId] = useState(initialZone && settings.zones.some((z) => z.id === initialZone) ? initialZone : "");
  const pickAddress = (id: string) => {
    setAddressId(id);
    const a = usable.find((x) => x.id === id);
    if (a) {
      setMode("home");
      setZoneId(a.zoneId);
      geo.setPosition(a.lat != null && a.lng != null ? { lat: a.lat, lng: a.lng } : null);
    } else geo.setPosition(null);
  };
  // Adresse enregistrée pour la prochaine fois : cochée d'office tant qu'aucune n'est enregistrée
  const [saveAddress, setSaveAddress] = useState(!profile?.address);
  const [payment, setPayment] = useState<PaymentMethod["id"]>(payments[0]?.id ?? "cod");
  const [errors, setErrors] = useState<Errors>({});
  const [sent, setSent] = useState<{ link: string; number: string | null; total: number } | null>(null);
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [serverError, setServerError] = useState<string | null>(null);
  const checkoutTracked = useRef(false);
  // Anti-doublon : une clé par tentative de commande, renvoyée telle quelle à chaque nouvel
  // essai (double clic, réponse perdue sur une connexion lente) ; nouvelle clé si le panier change.
  const orderKey = useRef<{ key: string; cart: string } | null>(null);
  const submitting = useRef(false);
  const networkFailures = useRef(0);

  const subtotal = cartSubtotal(items);

  // Meta Pixel : une fois par visite de la page, quand le panier est chargé
  useEffect(() => {
    if (!mounted || checkoutTracked.current || !items.length) return;
    checkoutTracked.current = true;
    track("InitiateCheckout", {
      content_ids: items.map((i) => i.slug),
      contents: items.map((i) => ({ id: i.slug, quantity: i.qty })),
      content_type: "product",
      num_items: items.reduce((n, i) => n + i.qty, 0),
      ...money(subtotal),
    });
  }, [mounted, items, subtotal]);

  if (!mounted) return <div className="skeleton h-96 rounded-card" aria-hidden="true" />;

  if (sent) {
    return (
      <div role="status" className="mx-auto max-w-lg rounded-card bg-surface p-8 text-center shadow-soft">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-success text-canvas">
          <IconCheck size={26} strokeWidth={2.5} />
        </span>
        <h2 className="mt-5 text-2xl font-extrabold">{sent.number ? t.checkout.placedTitle(sent.number) : t.checkout.sentTitle}</h2>
        <p className="mt-2 text-muted">{sent.number ? t.checkout.placedText(formatPrice(sent.total)) : t.checkout.sentText}</p>
        <Button href={sent.link} variant="whatsapp" size="lg" className="mt-6 max-sm:w-full max-sm:whitespace-normal">
          <IconWhatsApp size={20} />
          {t.checkout.sendWhatsapp}
        </Button>
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="mx-auto max-w-lg rounded-card bg-surface p-8 text-center shadow-soft">
        <p className="text-lg font-semibold">{t.cart.empty}</p>
        <Link href="/boutique" className={buttonClasses("primary", "md", "mt-5")}>
          {t.cart.emptyCta}
        </Link>
      </div>
    );
  }

  const zone = zones.find((z) => z.id === zoneId);
  const offered = items.some((i) => i.freeDelivery);
  const discount = codeDiscount(subtotal, promo);
  const fee = deliveryFee(mode, zone, subtotal - discount, freeFrom, offered);
  // Régions (réponse du client) : ni paiement à la livraison ni paiement en ligne avant l'envoi ;
  // Orange Money après le dépôt du colis. Aucun mode proposé : la commande se finit sur WhatsApp
  // (le serveur refuse aussi : region_whatsapp_only ; la base refuse le paiement à la livraison).
  const inRegion = mode === "home" && zone?.group === "region";
  const usablePayments = inRegion ? [] : payments;
  const whatsappOnly = inRegion;
  const selectedPayment = usablePayments.find((m) => m.id === payment) ?? usablePayments[0];
  const zoneGroups = [
    { label: "District de Bamako", zones: zones.filter((z) => z.group === "bamako") },
    { label: "Régions", zones: zones.filter((z) => z.group === "region") },
  ].filter((g) => g.zones.length);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Verrou immédiat (l'état « pending » n'est appliqué qu'au rendu suivant : un double clic passerait)
    if (pending || submitting.current) return;
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const get = (k: string) => String(form.get(k) ?? "").trim();
    const phone = normalizeMlPhone(get("phone"));
    const next: Errors = {};
    if (get("name").length < 3) next.name = t.checkout.errors.name;
    if (!phone) next.phone = t.checkout.errors.phone;
    if (mode === "home") {
      if (!zone) next.region = t.checkout.errors.required;
      if (get("address").length < 5) next.address = t.checkout.errors.address;
    }
    setErrors(next);
    setServerError(null);
    if (Object.keys(next).length || !phone) {
      formEl.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
      return;
    }

    // Région sans mode de paiement en ligne : récapitulatif WhatsApp, rien d'enregistré
    if (whatsappOnly) {
      const message = orderWhatsappMessage({
        lines: items.map((i) => ({ name: i.name, variant: i.variant, qty: i.qty, price: i.price })),
        customer: {
          name: get("name"),
          phone,
          region: zone?.name ?? "",
          city: get("city"),
          address: get("address"),
          note: get("note") || undefined,
          instructions: get("instructions") || undefined,
          position: geo.position,
        },
        delivery: `livraison en région, ${zone?.delay}`,
        payment: "orange_money",
        paymentNote: t.checkout.regionPayMethod,
        notice: t.checkout.regionPay,
        subtotal,
        discount,
        promoCode: discount > 0 && promo ? promo.code : null,
        fee: 0,
      });
      window.open(waLink(message), "_blank", "noopener,noreferrer");
      return;
    }

    const customer = {
      name: get("name"),
      phone,
      region: mode === "pickup" ? pickup.label : (zone?.name ?? ""),
      city: get("city"),
      address: mode === "pickup" ? "" : get("address"),
      note: get("note") || undefined,
    };

    const cart = items.map((i) => `${i.productId}:${i.qty}:${i.color ?? ""}:${i.storage ?? ""}`).join("|");
    if (!orderKey.current || orderKey.current.cart !== cart) orderKey.current = { key: newOrderKey(), cart };

    // 1. Enregistrement côté serveur : prix relus en base, stock décrémenté (place_order_once)
    submitting.current = true;
    setPending(true);
    let result: PlaceOrderResult;
    try {
      result = await placeOrder({
        idempotency_key: orderKey.current.key,
        customer: {
          name: customer.name,
          phone,
          zone_id: mode === "home" ? zone?.id : undefined,
          city: customer.city,
          address: customer.address,
          note: customer.note,
          promo_code: discount > 0 && promo ? promo.code : undefined,
          instructions: mode === "home" ? get("instructions") || undefined : undefined,
          lat: mode === "home" ? geo.position?.lat : undefined,
          lng: mode === "home" ? geo.position?.lng : undefined,
        },
        items: items.map((i) => ({ product_id: i.productId, qty: i.qty, color: i.color, storage: i.storage })),
        delivery: mode,
        payment: selectedPayment?.id ?? payment,
        website: get("website") || undefined,
        turnstile: get("cf-turnstile-response") || undefined,
        save_address: addressId === "new" && saveAddress,
        save_to_book: Boolean(profile) && addressId === "new" && mode === "home" && saveAddress && usable.length < MAX_ADDRESSES,
        address_label: addressLabel || undefined,
      });
      networkFailures.current = 0;
    } catch {
      // Connexion coupée : la commande a peut-être été enregistrée. Un nouvel essai avec la même
      // clé la retrouve sans la doubler ; au deuxième échec, envoi WhatsApp seul (comme avant).
      networkFailures.current += 1;
      result =
        networkFailures.current < 2
          ? { ok: false, error: t.checkout.networkRetry }
          : { ok: false, fallback: true, error: "Connexion impossible." };
    }
    submitting.current = false;
    setPending(false);
    setAttempt((n) => n + 1); // jeton anti-robot consommé : un nouveau est demandé

    // Session absente ou expirée : connexion puis retour ici, panier intact (navigateur)
    if (!result.ok && result.needsLogin) {
      router.push(`/compte/connexion?next=${encodeURIComponent("/commande")}`);
      return;
    }

    // Erreur métier (stock, zone, paiement…) : on reste sur le formulaire
    if (!result.ok && !result.fallback) {
      setServerError(result.error);
      requestAnimationFrame(() => document.getElementById("checkout-error")?.focus());
      return;
    }

    // 2. Récapitulatif WhatsApp : montants enregistrés en base (ou, en secours, ceux du panier)
    const placed = result.ok ? result : null;
    const message = orderWhatsappMessage({
      number: placed?.number,
      lines: placed?.lines ?? items.map((i) => ({ name: i.name, variant: i.variant, qty: i.qty, price: i.price })),
      customer: {
        ...(placed ? { ...customer, region: placed.region || customer.region } : customer),
        instructions: mode === "home" ? get("instructions") || undefined : undefined,
        position: mode === "home" ? geo.position : null,
      },
      delivery: mode === "pickup" ? pickup.label : `livraison, ${zone?.delay}`,
      pickup: mode === "pickup",
      payment: selectedPayment?.id ?? payment,
      subtotal: placed?.subtotal ?? subtotal,
      discount: placed ? placed.discount : 0,
      promoCode: placed?.promoCode,
      fee: placed?.fee ?? fee,
    });

    // Meta Pixel : commande confirmée. Purchase (optimisation sur la valeur) et
    // Lead (campagnes « prospects ») ; le numéro de commande sert d'identifiant.
    const total = placed?.total ?? subtotal + fee;
    const eventID = placed?.number ?? newEventId();
    track(
      "Purchase",
      {
        content_ids: items.map((i) => i.slug),
        contents: items.map((i) => ({ id: i.slug, quantity: i.qty })),
        content_type: "product",
        num_items: items.reduce((n, i) => n + i.qty, 0),
        ...money(total),
      },
      { eventID },
    );
    track("Lead", money(total), { eventID: `${eventID}-lead` });

    const link = waLink(message);
    setSent({ link, number: placed?.number ?? null, total });
    clear();
    // Ouverture automatique ; souvent bloquée après un appel réseau (mobile) : le bouton reste affiché
    window.open(link, "_blank", "noopener,noreferrer");
  };

  const radioCard = (checked: boolean) =>
    cn(
      "flex cursor-pointer items-center gap-3 rounded-2xl p-4 ring-1 transition-colors",
      checked ? "bg-accent-soft ring-accent" : "bg-raised/40 ring-line hover:ring-fg/40",
    );

  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[1.3fr_1fr] lg:gap-12">
      <div className="space-y-8">
        {usable.length > 0 && (
          <fieldset className="rounded-card bg-surface p-5 shadow-soft sm:p-7">
            <legend className="sr-only">Adresse de livraison</legend>
            <h2 className="text-xl font-extrabold">Livrer à</h2>
            <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-2.5 sm:grid-cols-2">
              {usable.map((a) => (
                <label key={a.id} className={radioCard(addressId === a.id)}>
                  <input type="radio" name="saved_address" checked={addressId === a.id} onChange={() => pickAddress(a.id)} className="size-5 shrink-0 accent-[var(--accent)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{a.label || a.recipientName}</span>
                    <span className="block truncate text-sm text-muted">{[a.address, a.city].filter(Boolean).join(", ")}</span>
                  </span>
                </label>
              ))}
              <label className={radioCard(addressId === "new")}>
                <input type="radio" name="saved_address" checked={addressId === "new"} onChange={() => pickAddress("new")} className="size-5 shrink-0 accent-[var(--accent)]" />
                <span className="font-semibold">Nouvelle adresse</span>
              </label>
            </div>
          </fieldset>
        )}
        <fieldset className="rounded-card bg-surface p-5 shadow-soft sm:p-7">
          <legend className="sr-only">{t.checkout.contact}</legend>
          <h2 className="text-xl font-extrabold">{t.checkout.contact}</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {/* Champ piège invisible : seuls les robots le remplissent */}
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
            <Field key={`name-${addressId}`} label={t.checkout.name} name="name" autoComplete="name" defaultValue={pre.fullName} required error={errors.name} />
            <Field
              key={`phone-${addressId}`}
              label={t.checkout.phone}
              name="phone"
              defaultValue={pre.phone}
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder={phonePlaceholder}
              hint={phoneHint}
              required
              error={errors.phone}
            />
          </div>
        </fieldset>

        <fieldset className="rounded-card bg-surface p-5 shadow-soft sm:p-7">
          <legend className="sr-only">{t.checkout.delivery}</legend>
          <h2 className="text-xl font-extrabold">{t.checkout.delivery}</h2>
          <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
            {zones.length > 0 && (
              <label className={radioCard(mode === "home")}>
                <input type="radio" name="mode" checked={mode === "home"} onChange={() => setMode("home")} className="size-5 accent-[var(--accent)]" />
                <span className="flex-1">
                  <span className="block font-semibold">{t.checkout.homeDelivery}</span>
                  <span className="block text-sm text-muted">{zone ? `${zone.delay} · ${fee ? formatPrice(fee) : t.checkout.deliveryQuote}` : t.checkout.chooseZone}</span>
                </span>
              </label>
            )}
            {pickup.enabled && (
              <label className={radioCard(mode === "pickup")}>
                <input type="radio" name="mode" checked={mode === "pickup"} onChange={() => setMode("pickup")} className="size-5 accent-[var(--accent)]" />
                <span className="flex-1">
                  <span className="block font-semibold">{pickup.label}</span>
                  <span className="block text-sm text-muted">
                    {pickup.delay ? `${pickup.delay} · ` : ""}
                    {t.checkout.pickupFree}
                  </span>
                </span>
              </label>
            )}
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {mode === "home" && (
              <SelectField
                label={t.checkout.region}
                name="region"
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                required
                error={errors.region}
                className="sm:col-span-2"
              >
                <option value="" disabled>
                  {t.checkout.choose}
                </option>
                {zoneGroups.map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.fee ? `${z.name} · ${formatPrice(z.fee)}` : z.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </SelectField>
            )}
            <Field
              key={`city-${addressId}`}
              label={t.checkout.city}
              name="city"
              autoComplete="address-level2"
              placeholder="Quartier, ville"
              defaultValue={pre.city}
              error={errors.city}
            />
            {mode === "home" && (
              <Field
                key={`address-${addressId}`}
                label={t.checkout.address}
                name="address"
                autoComplete="street-address"
                defaultValue={pre.address}
                placeholder="Rue, porte et repère (ex. derrière la pharmacie)"
                className="sm:col-span-2"
                error={errors.address}
              />
            )}
            {mode === "home" && (
              <TextareaField
                key={`instructions-${addressId}`}
                label="Consignes pour le livreur (facultatif)"
                name="instructions"
                defaultValue={pre.instructions}
                maxLength={300}
                rows={2}
                placeholder="Ex. Appeler en arrivant"
                className="sm:col-span-2"
              />
            )}
            {mode === "home" && (
              <div className="sm:col-span-2">
                <LocateButton geo={geo} />
              </div>
            )}
            <TextareaField label={t.checkout.note} name="note" className="sm:col-span-2" rows={2} />
          </div>
          {profile && addressId === "new" && (
            <div className="mt-4">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
                <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} className="size-5 accent-[var(--accent)]" />
                {mode === "home" && usable.length < MAX_ADDRESSES ? "Enregistrer cette adresse dans mon carnet" : "Enregistrer ces coordonnées pour ma prochaine commande"}
              </label>
              {saveAddress && mode === "home" && usable.length < MAX_ADDRESSES && (
                <Field
                  label="Nom de l'adresse (facultatif)"
                  value={addressLabel}
                  onChange={(e) => setAddressLabel(e.target.value.slice(0, 40))}
                  placeholder="Maison, Bureau…"
                  className="mt-2"
                />
              )}
            </div>
          )}
          {mode === "home" && <p className="mt-3 text-sm text-muted">{t.checkout.deliveryNote}</p>}
        </fieldset>

        <fieldset className="rounded-card bg-surface p-5 shadow-soft sm:p-7">
          <legend className="sr-only">{t.checkout.payment}</legend>
          <h2 className="text-xl font-extrabold">{t.checkout.payment}</h2>
          {whatsappOnly ? (
            <div role="status" className="mt-5 rounded-2xl bg-accent-soft p-4 text-sm ring-1 ring-accent/30">
              <p className="font-semibold">{t.checkout.regionPayTitle}</p>
              <p className="mt-1">{t.checkout.regionPay}</p>
            </div>
          ) : usablePayments.length > 1 ? (
            <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
              {usablePayments.map((m) => (
                <label key={m.id} className={radioCard(selectedPayment?.id === m.id)}>
                  <input
                    type="radio"
                    name="payment"
                    value={m.id}
                    checked={selectedPayment?.id === m.id}
                    onChange={() => setPayment(m.id)}
                    className="size-5 accent-[var(--accent)]"
                  />
                  <span className="font-semibold">{m.label}</span>
                </label>
              ))}
            </div>
          ) : (
            selectedPayment && (
              <p className="mt-5 flex items-center gap-3 rounded-2xl bg-accent-soft p-4 font-semibold ring-1 ring-accent/30">
                <IconCash size={22} className="shrink-0 text-accent" />
                {selectedPayment.label}
              </p>
            )
          )}
          {!whatsappOnly && selectedPayment?.instructions && <p className="mt-3 rounded-2xl bg-raised p-3 text-sm">{selectedPayment.instructions}</p>}
        </fieldset>
      </div>

      <aside className="lg:sticky lg:top-28 lg:self-start">
        <div className="rounded-card bg-surface p-5 shadow-soft sm:p-7">
          <h2 className="text-xl font-extrabold">{t.checkout.summary}</h2>
          <ul className="mt-4 divide-y divide-line">
            {items.map((i) => (
              <li key={i.key} className="flex items-center gap-3 py-3">
                <span className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-raised">
                  <SafeImage src={i.image} alt="" fill sizes="56px" className="object-contain" />
                  <span className="absolute end-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[0.65rem] font-bold text-on-accent">
                    {i.qty}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold [overflow-wrap:anywhere]">{i.name}</span>
                  {i.variant && <span className="block text-sm text-muted [overflow-wrap:anywhere]">{i.variant}</span>}
                  {i.imageIllustrative && <span className="block text-[0.6875rem] text-muted">{t.product.illustrative}</span>}
                </span>
                <span className="font-semibold whitespace-nowrap">{formatPrice(i.price * i.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-2 border-t border-line pt-4 text-[0.9375rem]">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">{t.cart.subtotal}</dt>
              <dd className="font-semibold whitespace-nowrap">{formatPrice(subtotal)}</dd>
            </div>
            {discount > 0 && promo && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Code {promo.code}</dt>
                <dd className="font-semibold whitespace-nowrap text-success">−{formatPrice(discount)}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <dt className="text-muted">{t.checkout.delivery}</dt>
              <dd className="font-semibold whitespace-nowrap">
                {mode === "pickup" ? t.checkout.pickupFree : fee ? formatPrice(fee) : t.checkout.chooseZoneShort}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
              <dt className="font-bold">{mode === "home" && !fee ? t.checkout.totalExclDelivery : t.checkout.total}</dt>
              <dd className="text-2xl font-extrabold tracking-tight whitespace-nowrap">{formatPrice(subtotal - discount + fee)}</dd>
            </div>
          </dl>
          <PromoCodeField subtotal={subtotal} className="mt-4" />
          <Turnstile action="order" resetKey={attempt} className="mt-5 min-h-[65px]" />
          {serverError && (
            <p id="checkout-error" tabIndex={-1} role="alert" className="mt-5 rounded-2xl bg-danger-soft p-3 text-sm font-medium text-danger outline-none">
              {serverError}
            </p>
          )}
          {whatsappOnly ? (
            <Button type="submit" variant="whatsapp" size="lg" className="mt-5 w-full max-sm:h-auto max-sm:min-h-14 max-sm:py-3 max-sm:whitespace-normal">
              <IconWhatsApp size={20} />
              {t.checkout.regionPayCta}
            </Button>
          ) : (
            <Button type="submit" size="lg" className="mt-5 w-full" disabled={pending} aria-busy={pending || undefined}>
              {pending && <IconSpinner size={18} />}
              {pending ? t.checkout.submitting : t.checkout.submit}
            </Button>
          )}
          <p className="mt-3 text-center text-sm text-muted">{t.checkout.noOnlinePayment}</p>
        </div>
      </aside>
    </form>
  );
}

/** Clé d'anti-doublon (uuid v4) ; crypto.randomUUID est absent hors HTTPS (essais sur le réseau local). */
function newOrderKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
