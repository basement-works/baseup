import { Suspense } from "react"
import { notFound } from "next/navigation"
import { AdminLang } from "@/components/admin/i18n"
import { PostEditor } from "@/components/admin/post-editor"
import { requireAdmin } from "@/lib/auth"
import { getPost } from "@/lib/blog/posts"
import { getAdminLang } from "@/lib/i18n/admin-server"

export const metadata = { title: "Edit article" }

export default function EditPost({ params, searchParams }: PageProps<"/admin/posts/[slug]">) {
  return (
    <Suspense>
      <Editor params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function Editor({ params, searchParams }: Pick<PageProps<"/admin/posts/[slug]">, "params" | "searchParams">) {
  await requireAdmin()
  const [lang, { slug }, { saved }] = await Promise.all([getAdminLang(), params, searchParams])
  const post = getPost(slug)
  if (!post) notFound()
  return (
    <AdminLang lang={lang}>
      <PostEditor key={post.slug} initial={post} justSaved={saved === "1"} />
    </AdminLang>
  )
}
