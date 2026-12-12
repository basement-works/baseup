/* eslint-disable @next/next/no-img-element -- gambar unggahan admin: ukuran bebas, tanpa optimasi */
import Link from "next/link"
import { Mark } from "@/components/brand/mark"
import type { Author, Post } from "@/lib/blog/posts"
import { fill, formatDate, getDict, href } from "@/lib/i18n"
import { cn } from "@/lib/utils"

export function AuthorAvatar({ author, size = 28 }: { author: Author; size?: number }) {
  const initials = author.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("")
  return author.avatar ? (
    <img src={author.avatar} alt="" width={size} height={size} loading="lazy" decoding="async" className="shrink-0 rounded-full border object-cover" style={{ width: size, height: size }} />
  ) : (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full border bg-secondary font-medium text-muted-foreground"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials}
    </span>
  )
}

export function AuthorLine({ post, size = 28, className }: { post: Post; size?: number; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5 text-[13.5px]", className)}>
      <AuthorAvatar author={post.author} size={size} />
      <span className="truncate font-medium text-foreground">{post.author.name}</span>
      <span className="text-muted-foreground">·</span>
      <time dateTime={post.date} className="shrink-0 text-muted-foreground">
        {formatDate(post.date, post.lang)}
      </time>
    </div>
  )
}

/** Banner artikel; tanpa banner -> bidang bergaris dengan mark Baseup. */
/** priority: banner yang terlihat saat halaman dibuka (LCP) dimuat lebih dulu; lainnya lazy. */
export function Banner({ post, className, priority = false }: { post: Pick<Post, "banner" | "title">; className?: string; priority?: boolean }) {
  return (
    <div className={cn("relative overflow-hidden bg-subtle", className)}>
      {post.banner ? (
        <img
          src={post.banner}
          alt=""
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center bg-[repeating-linear-gradient(135deg,transparent_0_11px,var(--border)_11px_12px)]">
          <span className="grid size-16 place-items-center rounded-2xl border bg-background shadow-sm">
            <Mark className="size-8" />
          </span>
        </div>
      )}
    </div>
  )
}

export const postHref = (p: Post) => href(p.lang, `/blog/${p.slug}`)

export function PostCard({ post, className }: { post: Post; className?: string }) {
  const t = getDict(post.lang).blog
  return (
    <Link href={postHref(post)} className={cn("group flex min-w-0 flex-col", className)}>
      <Banner post={post} className="aspect-[16/9] border-b" />
      <div className="flex flex-1 flex-col p-6 md:p-7">
        <p className="font-mono text-[11.5px] tracking-[0.08em] text-muted-foreground uppercase">
          {formatDate(post.date, post.lang)} · {fill(t.minRead, { n: post.readingMinutes })}
        </p>
        <h3 className="mt-3 text-balance text-[20px] leading-[1.25] font-semibold tracking-[-0.02em] transition-colors group-hover:text-brand">
          {post.title}
        </h3>
        {post.excerpt ? <p className="mt-2.5 line-clamp-3 text-pretty text-[14.5px] leading-[1.6] text-muted-foreground">{post.excerpt}</p> : null}
        <div className="mt-auto flex min-w-0 items-center gap-2.5 pt-6 text-[13.5px]">
          <AuthorAvatar author={post.author} size={24} />
          <span className="truncate font-medium">{post.author.name}</span>
        </div>
      </div>
    </Link>
  )
}
