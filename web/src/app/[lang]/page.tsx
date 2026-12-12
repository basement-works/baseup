import { notFound } from "next/navigation"
import { BlogSection } from "@/components/sections/blog"
import { Closing } from "@/components/sections/closing"
import { Destinations } from "@/components/sections/destinations"
import { Faq } from "@/components/sections/faq"
import { Features } from "@/components/sections/features"
import { Hero } from "@/components/sections/hero"
import { How } from "@/components/sections/how"
import { SiteShell } from "@/components/site/shell"
import { getDict, isLocale } from "@/lib/i18n"
import { site } from "@/lib/site"

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  const t = getDict(lang)

  // Data terstruktur: Google bisa menampilkan Baseup sebagai aplikasi Windows gratis.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Baseup",
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Windows 10, Windows 11",
    softwareVersion: site.version,
    description: t.meta.description,
    slogan: t.meta.share,
    inLanguage: lang,
    url: `${site.url}/${lang}`,
    downloadUrl: site.download,
    license: "https://opensource.org/licenses/MIT",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    publisher: { "@type": "Organization", name: site.maker },
    image: `${site.url}/opengraph-image`,
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <SiteShell lang={lang}>
        <Hero t={t.hero} ui={t.ui} />
        <How t={t.how} />
        <Features t={t.features} />
        <Destinations t={t.targets} />
        <Faq t={t.faq} />
        <BlogSection lang={lang} />
        <Closing t={t.closing} ui={t.ui} />
      </SiteShell>
    </>
  )
}
