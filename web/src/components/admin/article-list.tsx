"use client"
/* eslint-disable @next/next/no-img-element -- thumbnail banner */

import { useState } from "react"
import Link from "next/link"
import { FilePlus2, Pencil } from "lucide-react"
import { AdminBar } from "@/components/admin/chrome"
import { useAdmin } from "@/components/admin/i18n"
import { AuthorAvatar } from "@/components/blog/parts"
import type { Post } from "@/lib/blog/posts"
import { formatDate, locales, type Locale } from "@/lib/i18n/config"
import { cn } from "@/lib/utils"

export function ArticleList({ posts, storage, deleted }: { posts: Post[]; storage: "github" | "local"; deleted: boolean }) {
  const { lang, t } = useAdmin()
  const [filter, setFilter] = useState<Locale | "all">("all")
  const shown = filter === "all" ? posts : posts.filter((p) => p.lang === filter)

  return (
    <>
      <AdminBar />
      <main className="mx-auto max-w-[1240px] px-4 py-8 sm:px-5 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-semibold tracking-[-0.03em]">{t.articles}</h1>
            <p className="mt-1 text-[14px] text-muted-foreground">
              {t.count(posts.length)} · {storage === "github" ? t.storedGithub : t.storedLocal}
            </p>
          </div>
          <Link
            href="/admin/posts/new"
            className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3.5 text-[13.5px] font-medium text-primary-foreground transition-[background-color,transform] hover:bg-primary/85 active:scale-[0.98]"
          >
            <FilePlus2 className="size-4" /> {t.newArticle}
          </Link>
        </div>

        {deleted ? <p className="mt-6 rounded-md border bg-background px-3.5 py-2.5 text-[13.5px]">{t.deleted}</p> : null}

        <div className="mt-8 overflow-hidden rounded-xl border bg-background">
          <div className="flex items-center gap-1 border-b px-3 py-2" role="tablist">
            {(["all", ...locales] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={cn(
                  "h-7 rounded-md px-2.5 text-[12.5px] font-medium transition-colors",
                  filter === f ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f === "all" ? t.all : f.toUpperCase()}
                <span className="ml-1.5 text-muted-foreground">{f === "all" ? posts.length : posts.filter((p) => p.lang === f).length}</span>
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <p className="text-[15px] font-medium">{t.emptyTitle}</p>
              <p className="mt-1 text-[14px] text-muted-foreground">{t.emptyBody}</p>
            </div>
          ) : (
            <ul className="divide-y">
              {shown.map((p) => (
                <li key={p.slug}>
                  <Link href={`/admin/posts/${p.slug}`} className="group flex items-center gap-4 px-4 py-4 transition-colors hover:bg-subtle sm:px-5">
                    <div className="relative hidden h-12 w-20 shrink-0 overflow-hidden rounded-md border bg-subtle sm:block">
                      {p.banner ? <img src={p.banner} alt="" className="absolute inset-0 size-full object-cover" /> : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <p className="truncate text-[15px] font-medium">{p.title}</p>
                        <span className="shrink-0 rounded border px-1.5 font-mono text-[10px] leading-[16px] text-muted-foreground uppercase">{p.lang}</span>
                        {p.draft ? (
                          <span className="shrink-0 rounded-full bg-secondary px-2 font-mono text-[10px] leading-[18px] tracking-[0.06em] text-muted-foreground uppercase">{t.draft}</span>
                        ) : null}
                      </div>
                      <div className="mt-1 flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
                        <AuthorAvatar author={p.author} size={18} />
                        <span className="truncate">{p.author.name}</span>
                        <span>·</span>
                        <span className="shrink-0">{formatDate(p.date, lang)}</span>
                        <span className="hidden truncate font-mono text-[12px] md:inline">· /{p.lang}/blog/{p.slug}</span>
                      </div>
                    </div>
                    <Pencil className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </>
  )
}
