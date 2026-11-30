import type { Metadata } from "next";
import Image from "next/image";
import { siteConfig, storeAddress, telHref } from "@/config/site";
import { repairImage, repairSteps, repairVideos, services } from "@/data/home";
import { repairBrands, repairFacts, repairPriceLabel, repairPrices } from "@/data/repairs";
import { t } from "@/i18n";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { HexDivider, HexIcon, HexPattern } from "@/components/ui/Hex";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { IconCheck, IconPhone, IconPin, IconPlay, IconTiktok, IconWhatsApp } from "@/components/ui/icons";
import { RepairQuoteForm } from "@/components/sections/RepairQuoteForm";
import { WorkshopVideo } from "@/components/sections/WorkshopVideo";
import { ServiceGrid } from "@/components/sections/ServiceGrid";
import { getStoreInfo } from "@/lib/storefront";
import { storeAddressOf, tiktokHandleOf } from "@/lib/store-info";

export const metadata: Metadata = {
  title: "Réparation et services",
  description: `Réparation de smartphones à ${storeAddress} : écran, batterie, connecteur de charge, vitre arrière, déblocage, transfert de données. Tarifs indicatifs et devis sur WhatsApp.`,
  alternates: { canonical: "/reparation" },
};

/** Page Réparation et services : services, tarifs, parcours en 3 étapes, devis WhatsApp, vidéos. */
export default async function RepairPage() {
  const store = await getStoreInfo();
  // Formulation imposée pour le déblocage (AGENTS.md), reprise telle quelle sous les tarifs
  const unlockNote = services.find((s) => s.icon === "unlock")?.text;

  return (
    <>
      {/* En-tête */}
      <section className="relative overflow-hidden pt-28 pb-16 sm:pt-36 sm:pb-20">
        <HexPattern className="text-accent/10" />
        <Container className="relative grid items-center gap-10 lg:grid-cols-[1.25fr_1fr]">
          <div>
            <Badge tone="gold">{t.home.since(siteConfig.since)} · {siteConfig.tagline}</Badge>
            <h1 className="mt-5 text-[clamp(2.4rem,8.5vw,4.75rem)] leading-[0.95] font-extrabold tracking-[-0.045em]">
              {/* Espaces insécables avant « ? » et « ! » (typographie française) */}
              {t.repair.title.replace(/ !$/, "").replace(/ ([?:;])/g, " $1")}
              <span className="text-gold">&nbsp;!</span>
            </h1>
            <p className="mt-5 max-w-xl text-muted sm:text-lg">{t.repair.lead}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button href="#devis" variant="whatsapp" size="lg" className="max-sm:w-full max-sm:whitespace-normal max-sm:px-4 max-sm:text-center">
                <IconWhatsApp size={20} />
                {t.home.repairQuote}
              </Button>
              <Button href={telHref(store.phone)} variant="outline" size="lg">
                <IconPhone size={18} />
                {t.home.call}
              </Button>
            </div>
          </div>
          <div className="hex-soft aspect-hex relative mx-auto w-full max-w-[20rem] bg-raised lg:max-w-[24rem]">
            <Image src={repairImage.src} alt={repairImage.alt} fill preload sizes="(min-width: 1024px) 24rem, 80vw" quality={75} className="object-cover" />
          </div>
        </Container>
      </section>

      <Container>
        <HexDivider />
      </Container>

      {/* Services */}
      <section aria-labelledby="services-title" className="py-16 sm:py-24">
        <Container>
          <Reveal>
            <SectionHeading id="services-title" index={1} kicker={t.home.servicesKicker} title={t.repair.servicesTitle} />
          </Reveal>
          <ServiceGrid className="mt-10 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3" />
        </Container>
      </section>

      {/* Tarifs indicatifs (fiche du client) */}
      <section aria-labelledby="tarifs-title" className="pb-16 sm:pb-24">
        <Container>
          <Reveal>
            <SectionHeading id="tarifs-title" index={2} kicker={t.repair.pricesKicker} title={t.repair.pricesTitle} />
          </Reveal>
          <p className="mt-4 max-w-2xl text-muted">{t.repair.pricesLead}</p>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {repairPrices.map((r) => (
              <li key={r.service} className="rounded-card bg-surface p-5 shadow-soft ring-1 ring-fg/5">
                <h3 className="font-bold">
                  {r.service}
                  {r.service.startsWith("Déblocage") && unlockNote ? <span aria-hidden="true">&nbsp;*</span> : null}
                </h3>
                <p className="mt-1 text-lg font-extrabold text-gold-text tabular-nums">{repairPriceLabel(r)}</p>
                <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-muted">{t.repair.delay}</dt>
                  <dd>{r.delay.replace(/(\d) (h|min)\b/g, "$1\u00a0$2")}</dd>
                  <dt className="text-muted">{t.repair.warranty}</dt>
                  <dd>{r.warranty}</dd>
                </dl>
              </li>
            ))}
          </ul>
          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-semibold text-muted">{t.repair.brandsTitle}</h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {repairBrands.map((b) => (
                  <li key={b} className="rounded-full bg-raised px-4 py-2 text-sm font-semibold ring-1 ring-line">
                    {b}
                  </li>
                ))}
              </ul>
            </div>
            <ul className="space-y-2">
              {repairFacts.map((f) => (
                <li key={f} className="flex items-start gap-3">
                  <HexIcon tone="gold" size="sm" className="mt-0.5">
                    <IconCheck size={12} strokeWidth={2.75} />
                  </HexIcon>
                  <span className="font-medium">{f.replace(/ :/g, "\u00a0:")}</span>
                </li>
              ))}
            </ul>
          </div>
          {unlockNote && <p className="mt-6 max-w-3xl text-sm text-muted">* {unlockNote}</p>}
        </Container>
      </section>

      {/* Parcours en 3 étapes */}
      <section aria-labelledby="etapes-title" className="px-3 sm:px-4">
        <div className="relative mx-auto max-w-[90rem] overflow-hidden rounded-card-lg bg-navy py-16 ring-1 ring-accent/20 sm:py-24">
          <HexPattern />
          <Container className="relative">
            <Reveal>
              <SectionHeading id="etapes-title" index={3} tone="dark" kicker={t.repair.stepsKicker} title={t.repair.stepsTitle} />
            </Reveal>
            <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-6">
              {repairSteps.map((step, i) => (
                <li key={step.title}>
                  <Reveal delay={i * 0.08} className="flex gap-4 md:block">
                    <HexIcon tone="solid" size="lg">
                      <span className="text-lg font-extrabold tabular-nums">{i + 1}</span>
                    </HexIcon>
                    <div>
                      <h3 className="text-2xl font-extrabold tracking-tight md:mt-5 sm:text-3xl">{step.title}</h3>
                      <p className="mt-2 max-w-sm leading-relaxed text-fg/80">{step.text}</p>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ol>
            <div className="mt-12">
              <Button href="#devis" variant="whatsapp" size="lg" className="max-sm:w-full max-sm:whitespace-normal max-sm:px-4 max-sm:text-center">
                <IconWhatsApp size={20} />
                {t.home.repairQuote}
              </Button>
            </div>
          </Container>
        </div>
      </section>

      {/* Vidéos de réparation (emplacement prêt) */}
      <section aria-labelledby="videos-title" className="py-16 sm:py-24">
        <Container>
          <Reveal>
            <SectionHeading id="videos-title" index={4} kicker={t.repair.videosKicker} title={t.repair.videosTitle} />
          </Reveal>
          {siteConfig.features.workshopVideo ? (
            // Vidéo d'atelier (accord du technicien et du client requis : config/site.ts)
            <div className="mt-10 grid items-center gap-6 sm:grid-cols-[18rem_minmax(0,1fr)] sm:gap-10">
              <WorkshopVideo
                mp4="/photos/videos/atelier-reparation.mp4"
                webm="/photos/videos/atelier-reparation.webm"
                poster="/photos/videos/atelier-reparation-apercu.webp"
                label="Un technicien de Mobile Empire répare un téléphone à l'atelier"
              />
              <div>
                <p className="max-w-xl text-muted">{t.repair.videosMore}</p>
                {store.social.tiktok && (
                  <Button href={store.social.tiktok} variant="light" size="md" className="mt-4">
                    <IconTiktok size={16} />
                    {tiktokHandleOf(store.social.tiktok)}
                  </Button>
                )}
              </div>
            </div>
          ) : repairVideos.length > 0 ? (
            <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {repairVideos.map((v) => (
                <li key={v.src} className="overflow-hidden rounded-card bg-surface shadow-soft">
                  <video src={v.src} poster={v.poster} controls preload="none" playsInline className="aspect-[9/16] w-full bg-raised object-cover" />
                  <p className="p-4 font-semibold">{v.title}</p>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} aria-hidden="true" className={i > 0 ? "hidden sm:block" : undefined}>
                  <div className="relative grid aspect-[9/16] max-h-[26rem] w-full place-items-center overflow-hidden rounded-card bg-surface ring-1 ring-fg/8">
                    <HexPattern className="text-accent/10" />
                    <HexIcon tone="gold" size="lg">
                      <IconPlay size={22} />
                    </HexIcon>
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-4 sm:col-span-3">
                <p className="max-w-xl text-muted">{t.repair.videosEmpty}</p>
                {store.social.tiktok && (
                  <Button href={store.social.tiktok} variant="light" size="md">
                    <IconTiktok size={16} />
                    {tiktokHandleOf(store.social.tiktok)}
                  </Button>
                )}
              </div>
            </div>
          )}
        </Container>
      </section>

      {/* Demande de devis : enregistrée en base, puis envoyée sur WhatsApp */}
      <section id="devis" aria-labelledby="devis-title" className="scroll-mt-24 pb-20 sm:pb-28">
        <Container>
          <div className="relative grid gap-8 overflow-hidden rounded-card-lg bg-raised/40 p-5 ring-1 ring-gold/30 sm:p-10 lg:grid-cols-[1fr_1.3fr] lg:items-start">
            <HexPattern className="text-gold/10" />
            <div className="relative">
              <h2 id="devis-title" className="text-[clamp(1.75rem,5vw,2.5rem)] leading-tight font-extrabold tracking-tight">
                {t.repair.ctaTitle}
              </h2>
              <p className="mt-2 max-w-xl text-muted">{t.repair.ctaText}</p>
              <p className="mt-4 flex items-center gap-2 text-sm font-semibold">
                <IconPin size={16} className="shrink-0 text-accent" />
                {storeAddressOf(store)}
              </p>
            </div>
            <div className="relative">
              <RepairQuoteForm />
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}
