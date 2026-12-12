import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { ArrowDownToLine, Sparkles } from "lucide-react"
import { SiteShell } from "@/components/site/shell"
import { Container, Eyebrow } from "@/components/site/ui"
import { releases, type ChangeKind } from "@/lib/changelog"
import { fill, formatDate, getDict, isLocale } from "@/lib/i18n"
import { site } from "@/lib/site"
import { cn } from "@/lib/utils"

export async function generateMetadata({ params }: PageProps<"/[lang]/changelog">): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  const t = getDict(lang).changelog
  return {
    title: t.eyebrow,
    description: t.metaDescription,
    alternates: { canonical: `/${lang}/changelog`, languages: { en: "/en/changelog", id: "/id/changelog" } },
  }
}

const KIND: Record<ChangeKind, string> = {
  new: "text-brand bg-brand/10 ring-brand/20",
  improved: "text-foreground/75 bg-secondary ring-border",
  fixed: "text-success bg-success/10 ring-success/20",
  security: "text-[#b45309] bg-[#f59e0b]/12 ring-[#f59e0b]/25 dark:text-[#fbbf24]",
}
const ORDER: ChangeKind[] = ["new", "security", "improved", "fixed"]

export default async function Changelog({ params }: PageProps<"/[lang]/changelog">) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  const t = getDict(lang).changelog
  const latest = releases.find((r) => r.version)?.version

  return (
    <SiteShell lang={lang}>
      <Container className="pt-16 pb-12 md:pt-24 md:pb-16">
        <Eyebrow className="mb-5">{t.eyebrow}</Eyebrow>
        <h1 className="max-w-3xl text-balance text-[clamp(2.2rem,5vw,3.75rem)] leading-[1.04] font-semibold tracking-[-0.04em]">{t.title}</h1>
        <p className="mt-5 max-w-xl text-pretty text-[17px] leading-[1.6] text-muted-foreground">{t.sub}</p>
      </Container>

      <ol className="border-t">
        {releases.map((r) => {
          const id = r.version ? `v${r.version}` : "next"
          const groups = ORDER.map((k) => ({ k, items: r.changes.filter((c) => c.kind === k) })).filter((g) => g.items.length)
          const isLatest = r.version === latest
          return (
            <li key={id} id={id} className="grid scroll-mt-20 border-b last:border-b-0 md:grid-cols-[260px_1fr]">
              {/* kolom versi: menempel saat isi rilis digulir */}
              <div className="border-b px-6 pt-10 pb-6 md:border-r md:border-b-0 md:px-10 md:pb-10">
                <div className="md:sticky md:top-24">
                  <a href={`#${id}`} className="group inline-flex items-center gap-2">
                    {r.version ? (
                      <span className="font-mono text-[15px] font-medium tracking-[-0.01em]">v{r.version}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-mono text-[13px] font-medium tracking-[0.04em] text-brand uppercase">
                        <Sparkles className="size-3.5" />
                        {t.next}
                      </span>
                    )}
                    {isLatest ? (
                      <span className="rounded-full bg-foreground px-2 py-0.5 font-mono text-[10px] font-medium tracking-[0.06em] text-background uppercase">{t.latest}</span>
                    ) : null}
                  </a>
                  {r.date ? (
                    <time dateTime={r.date} className="mt-1.5 block text-[13.5px] text-muted-foreground">
                      {formatDate(r.date, lang)}
                    </time>
                  ) : null}
                  {isLatest ? (
                    <a
                      href={site.download}
                      className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12.5px] font-medium transition-colors hover:bg-accent"
                    >
                      <ArrowDownToLine className="size-3.5" />
                      {fill(t.download, { v: r.version! })}
                    </a>
                  ) : null}
                </div>
              </div>

              <div className="px-6 pt-2 pb-10 md:px-12 md:pt-10 md:pb-14">
                <h2 className="text-balance text-[clamp(1.45rem,2.6vw,1.9rem)] leading-[1.2] font-semibold tracking-[-0.03em]">{r.title[lang]}</h2>
                <div className="mt-7 flex flex-col gap-7">
                  {groups.map((g) => (
                    <section key={g.k}>
                      <h3 className="sr-only">{t.kinds[g.k]}</h3>
                      <ul className="flex flex-col gap-3">
                        {g.items.map((c, i) => (
                          <li key={i} className="grid grid-cols-[92px_1fr] items-start gap-3 sm:grid-cols-[104px_1fr]">
                            <span
                              aria-hidden={i > 0}
                              className={cn(
                                "mt-[3px] inline-flex w-fit items-center rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium tracking-[0.06em] uppercase ring-1 ring-inset",
                                KIND[g.k],
                                i > 0 && "invisible",
                              )}
                            >
                              {t.kinds[g.k]}
                            </span>
                            <span className="text-pretty text-[15.5px] leading-[1.6] text-foreground/85">{c.text[lang]}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              </div>
            </li>
          )
        })}
      </ol>
    </SiteShell>
  )
}
