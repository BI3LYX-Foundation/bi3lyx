import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocaleLink as Link } from "@/components/LocaleLink";
import { ExplorerLookup } from "@/components/ExplorerLookup";
import { ExplorerIndexedData } from "@/components/ExplorerIndexedData";
import { Icon } from "@/components/Icon";
import { PageHero } from "@/components/PageHero";
import { tx } from "@/lib/i18n/messages";
import { localizedMetadata } from "@/lib/i18n/metadata";
import { isLocale, type Locale } from "@/lib/i18n/routing";

type PageProps = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  return localizedMetadata(
    localeParam,
    "/explorer",
    tx(localeParam, "Mainnet explorer"),
    tx(localeParam, "Block 1 is active on BI3LYX Mainnet."),
  );
}

export default async function ExplorerPage({ params }: PageProps) {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale: Locale = localeParam;
  const t = (source: string) => tx(locale, source);

  return (
    <>
      <PageHero
        locale={locale}
        eyebrow={t("Mainnet explorer")}
        title={<>{t("Block 1 is active on BI3LYX Mainnet.")}</>}
        lead={t("Le bloc 1 Mainnet est actif. L'explorateur affiche les blocs et transactions récents via un relais Core strictement en lecture seule ; les historiques et soldes par adresse ne sont pas disponibles.")}
        status={{ tone: "live", label: t("Read-only Core RPC") }}
      >
        <Link href="/documentation/api-developpeur" className="btn btn-brand">
          {t("API développeur")}
          <Icon name="arrow" size={17} />
        </Link>
        <Link href="/reseau" className="btn btn-outline-ink">
          {t("Consulter l'état du réseau")}
        </Link>
      </PageHero>

      <section className="section section--compact-top">
        <div className="container">
          <ExplorerLookup locale={locale} />
        </div>
      </section>
      <section className="section section--compact-top">
        <div className="container">
          <ExplorerIndexedData locale={locale} />
        </div>
      </section>
    </>
  );
}
