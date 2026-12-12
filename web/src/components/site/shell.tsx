import { Footer } from "@/components/site/footer"
import { Header } from "@/components/site/header"
import { getDict, type Locale } from "@/lib/i18n"

/** Bingkai halaman: kolom bergaris tipis di tengah, header & footer bersama. */
export function SiteShell({ lang, children }: { lang: Locale; children: React.ReactNode }) {
  const t = getDict(lang)
  return (
    <div lang={lang} className="mx-auto flex min-h-dvh max-w-[1240px] flex-col border-x">
      <Header lang={lang} t={t.nav} ui={t.ui} />
      <main className="flex-1">{children}</main>
      <Footer lang={lang} />
    </div>
  )
}
