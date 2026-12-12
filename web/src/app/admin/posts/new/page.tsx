import { Suspense } from "react"
import { AdminLang } from "@/components/admin/i18n"
import { PostEditor } from "@/components/admin/post-editor"
import { requireAdmin } from "@/lib/auth"
import { listPosts } from "@/lib/blog/posts"
import { getAdminLang } from "@/lib/i18n/admin-server"

export const metadata = { title: "New article" }

export default function NewPost() {
  return (
    <Suspense>
      <Editor />
    </Suspense>
  )
}

async function Editor() {
  await requireAdmin()
  const lang = await getAdminLang()
  // penulis bawaan = penulis artikel terakhir; bahasa artikel = bahasa admin
  const last = listPosts({ includeDrafts: true })[0]
  return (
    <AdminLang lang={lang}>
      <PostEditor initial={{ author: last?.author ?? { name: "" }, lang }} />
    </AdminLang>
  )
}
