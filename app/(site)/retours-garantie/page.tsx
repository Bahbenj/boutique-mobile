import type { Metadata } from "next";
import Link from "next/link";
import { siteConfig, telHref } from "@/config/site";
import { LegalPage } from "@/components/sections/LegalPage";
import { getStoreInfo } from "@/lib/storefront";
import { storeAddressOf } from "@/lib/store-info";

export const metadata: Metadata = {
  title: "Retours et garantie",
  description: `Échanges, retours et garantie des produits achetés chez ${siteConfig.name}.`,
  alternates: { canonical: "/retours-garantie" },
};

/**
 * Texte TYPE, à faire valider par le client (TODO client) : délai de retour,
 * durée de garantie, conditions. La durée est propre à chaque produit (sa fiche).
 */
export default async function ReturnsPage() {
  const store = await getStoreInfo();
  const { name } = siteConfig;
  const { phone } = store;
  const storeAddress = storeAddressOf(store);
  return (
    <LegalPage
      title="Retours et garantie"
      lead="Un souci avec un produit ? Voici comment nous le réglons, simplement."
      updated="novembre 2026"
    >
      <section>
        <h2>1. Échange ou retour</h2>
        <p>
          <strong>Accessoires et téléphones d&apos;occasion</strong> : vous disposez de <strong>24 heures</strong> après la réception
          pour demander un échange ou un retour, si le produit est dans son état d&apos;origine : non utilisé, complet (boîte,
          accessoires, notices) et non endommagé. Pour un smartphone neuf, contactez-nous : nous vous indiquons les conditions
          d&apos;échange.
        </p>
        <ul>
          <li>Contactez-nous d&apos;abord sur WhatsApp ou par téléphone avec votre numéro de commande.</li>
          <li>Rapportez le produit au magasin ({storeAddress}) ou convenons ensemble d&apos;un retrait.</li>
          <li>Après vérification, nous vous proposons un échange, un avoir ou un remboursement.</li>
        </ul>
        <p>
          Ne sont ni repris ni échangés : les produits utilisés ou abîmés par l&apos;usage, les protections d&apos;écran posées et les
          produits personnalisés à votre demande.
        </p>
      </section>

      <section>
        <h2>2. Produit défectueux à la réception</h2>
        <p>
          Vérifiez le colis devant le livreur avant de payer. Si un produit ne fonctionne pas ou est abîmé, signalez-le-nous sous 48
          heures : nous l&apos;échangeons sans frais.
        </p>
      </section>

      <section>
        <h2>3. Garantie</h2>
        <p>
          La durée de garantie dépend du produit et figure sur sa fiche : par exemple <strong>1 mois</strong> ou{" "}
          <strong>3 mois</strong> selon le smartphone, <strong>24 heures</strong> pour les accessoires et les téléphones
          d&apos;occasion. Certains produits sont vendus <strong>sans garantie</strong>, ce qui est
          aussi indiqué sur leur fiche. La garantie court à compter de l&apos;achat et couvre les défauts de fabrication.
        </p>
        <p>La garantie ne couvre pas :</p>
        <ul>
          <li>la casse, les chocs, les rayures et l&apos;oxydation (contact avec un liquide) ;</li>
          <li>l&apos;usure normale, notamment de la batterie ;</li>
          <li>un appareil ouvert ou réparé par un tiers, ou une modification du logiciel non effectuée par nous.</li>
        </ul>
      </section>

      <section>
        <h2>4. Réparations</h2>
        <p>
          Chaque réparation fait l&apos;objet d&apos;un devis accepté avant intervention. Selon la réparation, elle est garantie ou non :
          c&apos;est indiqué dans les{" "}
          <Link href="/reparation" className="font-semibold text-accent underline-offset-4 hover:underline">
            tarifs de la page Réparation
          </Link>{" "}
          et sur le devis. Les dommages sans rapport avec la réparation effectuée ne sont pas couverts.
        </p>
      </section>

      <section>
        <h2>5. Nous contacter</h2>
        <p>
          {name}, {storeAddress}. Téléphone et WhatsApp :{" "}
          <a href={telHref(phone)} className="font-semibold text-accent underline-offset-4 hover:underline">
            {phone}
          </a>
          . Voir aussi nos <Link href="/cgv" className="font-semibold text-accent underline-offset-4 hover:underline">conditions générales de vente</Link>.
        </p>
      </section>
    </LegalPage>
  );
}
