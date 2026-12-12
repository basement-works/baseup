import Link from "next/link"
import { Logo } from "@/components/brand/mark"
import { Container } from "@/components/site/ui"
import { fill, getDict, href, type Locale } from "@/lib/i18n"
import { site } from "@/lib/site"

export function Footer({ lang }: { lang: Locale }) {
  const t = getDict(lang)
  const f = t.footer
  const product = [
    { href: `${href(lang)}#how-it-works`, label: t.nav.how },
    { href: `${href(lang)}#features`, label: t.nav.features },
    { href: `${href(lang)}#targets`, label: t.nav.targets },
    { href: `${href(lang)}#faq`, label: t.nav.faq },
    { href: href(lang, "/blog"), label: t.nav.blog },
    { href: href(lang, "/changelog"), label: t.nav.changelog },
  ]
  const resources = [
    { href: site.download, label: f.installer },
    { href: `${site.repo}/releases`, label: f.releases },
    { href: site.repo, label: f.github },
    { href: `${site.repo}/issues`, label: f.issue },
  ]
  return (
    <footer className="border-t">
      <Container className="grid gap-10 py-12 sm:grid-cols-2 md:grid-cols-[2fr_1fr_1fr]">
        <div className="flex flex-col gap-4 sm:col-span-2 md:col-span-1">
          <Link href={href(lang)} className="flex w-fit items-center gap-2.5">
            <Logo />
          </Link>
          <p className="max-w-xs text-pretty text-[14px] leading-[1.6] text-muted-foreground">{fill(f.tagline, { maker: site.maker })}</p>
        </div>
        <FooterList title={f.product} items={product} />
        <FooterList title={f.resources} items={resources} />
      </Container>
      <Container className="flex flex-wrap items-center justify-between gap-2 border-t py-6 text-[13px] text-muted-foreground">
        <span>{fill(f.rights, { maker: site.maker })}</span>
        <span>{fill(f.version, { v: site.version })}</span>
      </Container>
    </footer>
  )
}

function FooterList({ title, items }: { title: string; items: { href: string; label: string }[] }) {
  return (
    <div>
      <p className="mb-3 text-[13px] font-medium">{title}</p>
      <ul className="flex flex-col gap-2">
        {items.map((l) => (
          <li key={l.label}>
            {l.href.startsWith("/") ? (
              <Link href={l.href} className="text-[14px] text-muted-foreground transition-colors hover:text-foreground">
                {l.label}
              </Link>
            ) : (
              <a href={l.href} className="text-[14px] text-muted-foreground transition-colors hover:text-foreground">
                {l.label}
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
