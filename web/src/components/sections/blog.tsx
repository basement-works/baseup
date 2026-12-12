import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { PostCard } from "@/components/blog/parts"
import { Container, SectionHeader } from "@/components/site/ui"
import { listPosts } from "@/lib/blog/posts"
import { getDict, href, type Locale } from "@/lib/i18n"

/** Tiga artikel terbaru di halaman utama. Tidak tampil bila belum ada artikel. */
export function BlogSection({ lang }: { lang: Locale }) {
  const t = getDict(lang).blog
  const posts = listPosts({ lang }).slice(0, 3)
  if (!posts.length) return null
  return (
    <section id="blog" className="border-t pt-20 md:pt-28">
      <Container className="flex flex-wrap items-end justify-between gap-6">
        <SectionHeader eyebrow={t.eyebrow} title={t.title} />
        <Link
          href={href(lang, "/blog")}
          className="group inline-flex items-center gap-1.5 text-[14.5px] font-medium text-foreground/80 transition-colors hover:text-foreground"
        >
          {t.all} <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </Link>
      </Container>
      <div className="mt-14 grid border-t md:grid-cols-3">
        {posts.map((p) => (
          <PostCard key={p.slug} post={p} className="border-b last:border-b-0 md:border-b-0 md:not-last:border-r" />
        ))}
      </div>
    </section>
  )
}
