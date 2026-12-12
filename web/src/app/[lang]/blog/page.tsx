import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { AuthorLine, Banner, PostCard, postHref } from "@/components/blog/parts"
import { SiteShell } from "@/components/site/shell"
import { Container, Eyebrow } from "@/components/site/ui"
import { listPosts } from "@/lib/blog/posts"
import { fill, getDict, isLocale } from "@/lib/i18n"

export async function generateMetadata({ params }: PageProps<"/[lang]/blog">): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  const t = getDict(lang).blog
  return {
    title: t.eyebrow,
    description: t.metaDescription,
    alternates: { canonical: `/${lang}/blog`, languages: { en: "/en/blog", id: "/id/blog" } },
  }
}

export default async function BlogIndex({ params }: PageProps<"/[lang]/blog">) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  const t = getDict(lang).blog
  const [lead, ...rest] = listPosts({ lang })

  return (
    <SiteShell lang={lang}>
      <Container className="pt-16 pb-12 md:pt-24 md:pb-14">
        <Eyebrow className="mb-5">{t.eyebrow}</Eyebrow>
        <h1 className="max-w-3xl text-balance text-[clamp(2.2rem,5vw,3.75rem)] leading-[1.04] font-semibold tracking-[-0.04em]">{t.title}</h1>
        <p className="mt-5 max-w-xl text-pretty text-[17px] leading-[1.6] text-muted-foreground">{t.sub}</p>
      </Container>

      {!lead ? (
        <div className="border-t px-6 py-24 text-center text-muted-foreground md:px-14">{t.empty}</div>
      ) : (
        <>
          {/* artikel terbaru, besar */}
          <Link href={postHref(lead)} className="group grid border-t lg:grid-cols-[1.25fr_1fr]">
            <Banner post={lead} priority className="aspect-[16/9] border-b lg:aspect-auto lg:min-h-[380px] lg:border-r lg:border-b-0" />
            <div className="flex min-w-0 flex-col p-6 md:p-12">
              <p className="font-mono text-[11.5px] tracking-[0.08em] text-muted-foreground uppercase">
                {t.latest} · {fill(t.minRead, { n: lead.readingMinutes })}
              </p>
              <h2 className="mt-4 text-balance text-[clamp(1.6rem,3vw,2.3rem)] leading-[1.15] font-semibold tracking-[-0.035em] transition-colors group-hover:text-brand">
                {lead.title}
              </h2>
              {lead.excerpt ? <p className="mt-4 text-pretty text-[16px] leading-[1.6] text-muted-foreground">{lead.excerpt}</p> : null}
              <AuthorLine post={lead} className="mt-auto pt-8" />
            </div>
          </Link>

          {rest.length ? (
            <div className="grid border-t sm:grid-cols-2 lg:grid-cols-3">
              {rest.map((p) => (
                <PostCard key={p.slug} post={p} className="border-b sm:odd:border-r lg:odd:border-r-0 lg:not-[:nth-child(3n)]:border-r" />
              ))}
            </div>
          ) : null}
        </>
      )}
    </SiteShell>
  )
}
