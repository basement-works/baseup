import { Suspense } from "react"
import { AdminLang } from "@/components/admin/i18n"
import { ArticleList } from "@/components/admin/article-list"
import { requireAdmin } from "@/lib/auth"
import { listPosts } from "@/lib/blog/posts"
import { storageMode } from "@/lib/blog/store"
import { getAdminLang } from "@/lib/i18n/admin-server"

export const metadata = { title: "Articles" }

export default function AdminHome({ searchParams }: PageProps<"/admin">) {
  return (
    <Suspense>
      <Articles searchParams={searchParams} />
    </Suspense>
  )
}

async function Articles({ searchParams }: Pick<PageProps<"/admin">, "searchParams">) {
  await requireAdmin()
  const [lang, { deleted }] = await Promise.all([getAdminLang(), searchParams])
  return (
    <AdminLang lang={lang}>
      <ArticleList posts={listPosts({ includeDrafts: true })} storage={storageMode()} deleted={!!deleted} />
    </AdminLang>
  )
}
