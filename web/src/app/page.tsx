import { Rail, TopBar } from "@/components/shell/rail"
import { Hero } from "@/components/sections/hero"
import { How } from "@/components/sections/how"
import { Features } from "@/components/sections/features"
import { Destinations } from "@/components/sections/destinations"
import { Faq } from "@/components/sections/faq"
import { Closing } from "@/components/sections/closing"
import { site } from "@/lib/site"

// Data terstruktur: Google bisa menampilkan Baseup sebagai aplikasi Windows gratis.
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Baseup",
  applicationCategory: "UtilitiesApplication",
  operatingSystem: "Windows 10, Windows 11",
  softwareVersion: site.version,
  description:
    "Back it up with Baseup. Scheduled MySQL, PostgreSQL, SQLite, and folder backups for Windows, verified after every run. Free and open source.",
  slogan: "Back it up with Baseup",
  url: site.url,
  downloadUrl: site.download,
  license: "https://opensource.org/licenses/MIT",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  publisher: { "@type": "Organization", name: site.maker },
  image: `${site.url}/opengraph-image`,
}

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <Rail />
      <div className="p-(--gap) md:pl-[calc(4rem+var(--gap)*2)]">
        <TopBar />
        <main className="flex flex-col gap-(--gap) pb-6">
          <Hero />
          <How />
          <Features />
          <Destinations />
          <Faq />
          <Closing />
        </main>
      </div>
    </>
  )
}
