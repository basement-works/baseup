import type { Metadata } from "next"
import { Suspense } from "react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { AuthorAvatar, Banner, PostCard } from "@/components/blog/parts"
import { SiteShell } from "@/components/site/shell"
import { getPost, listPosts, renderMarkdown } from "@/lib/blog/posts"
import { fill, formatDate, getDict, href, isLocale, locales } from "@/lib/i18n"

// Placeholder: dengan Cache Components, daftar parameter tidak boleh kosong.
const NONE = "__none"

export function generateStaticParams() {
  return locales.flatMap((lang) => {
    const slugs = listPosts({ lang }).map((p) => ({ lang, slug: p.slug }))
    return slugs.length ? slugs : [{ lang, slug: NONE }]
  })
}

export async function generateMetadata({ params }: PageProps<"/[lang]/blog/[slug]">): Promise<Metadata> {
  const { slug } = await params
  const post = getPost(slug)
  if (!post || post.draft) return {}
  return {
    title: post.title,
    description: post.excerpt || undefined,
    alternates: { canonical: `/${post.lang}/blog/${post.slug}` },
    authors: [{ name: post.author.name }],
    openGraph: {
      type: "article",
      title: post.title,
      description: post.excerpt || undefined,
      publishedTime: post.date,
      authors: [post.author.name],
      ...(post.banner ? { images: [post.banner] } : {}),
    },
  }
}

export default function BlogPostPage({ params }: PageProps<"/[lang]/blog/[slug]">) {
  // artikel yang dikenal saat build sudah diprerender utuh; Suspense hanya untuk slug baru
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <BlogPost params={params} />
    </Suspense>
  )
}

async function BlogPost({ params }: Pick<PageProps<"/[lang]/blog/[slug]">, "params">) {
  const { lang, slug } = await params
  if (!isLocale(lang)) notFound()
  const post = getPost(slug)
  if (!post || post.draft) notFound()
  const t = getDict(lang).blog
  const more = listPosts({ lang: post.lang })
    .filter((p) => p.slug !== post.slug)
    .slice(0, 3)

  return (
    <SiteShell lang={lang}>
      <article lang={post.lang}>
        <header className="mx-auto max-w-3xl px-6 pt-12 pb-10 md:pt-20 md:pb-12">
          <Link href={href(lang, "/blog")} className="inline-flex items-center gap-1.5 text-[14px] text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="size-4" /> {t.back}
          </Link>
          <p className="mt-10 font-mono text-[11.5px] tracking-[0.08em] text-muted-foreground uppercase">
            <time dateTime={post.date}>{formatDate(post.date, lang)}</time> · {fill(t.minRead, { n: post.readingMinutes })}
          </p>
          <h1 className="mt-4 text-balance text-[clamp(2rem,5vw,3.4rem)] leading-[1.08] font-semibold tracking-[-0.04em]">{post.title}</h1>
          {post.excerpt ? <p className="mt-5 text-pretty text-[18px] leading-[1.55] text-muted-foreground md:text-[19px]">{post.excerpt}</p> : null}
          <div className="mt-8 flex items-center gap-3">
            <AuthorAvatar author={post.author} size={40} />
            <div className="min-w-0 text-[14px] leading-tight">
              <p className="truncate font-medium">{post.author.name}</p>
              {post.author.role ? <p className="mt-0.5 truncate text-muted-foreground">{post.author.role}</p> : null}
            </div>
          </div>
        </header>

        <Banner post={post} priority className="aspect-[16/9] border-y md:aspect-[21/9]" />

        <div className="prose-blog mx-auto max-w-3xl px-6 py-12 md:py-20" dangerouslySetInnerHTML={{ __html: renderMarkdown(post.content) }} />
      </article>

      {more.length ? (
        <section className="border-t">
          <p className="px-6 pt-12 pb-8 font-mono text-[12px] tracking-[0.08em] text-muted-foreground uppercase md:px-14">{t.more}</p>
          <div className="grid border-t md:grid-cols-3">
            {more.map((p) => (
              <PostCard key={p.slug} post={p} className="border-b last:border-b-0 md:border-b-0 md:not-last:border-r" />
            ))}
          </div>
        </section>
      ) : null}
    </SiteShell>
  )
}
