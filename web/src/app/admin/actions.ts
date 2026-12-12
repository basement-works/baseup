"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { checkCredentials, createSession, destroySession, requireAdmin } from "@/lib/auth"
import { SLUG_RE, getPost, serialize } from "@/lib/blog/posts"
import { removePost, saveImage, storageMode, writePost } from "@/lib/blog/store"
import { getAdminDict } from "@/lib/i18n/admin"
import { getAdminLang } from "@/lib/i18n/admin-server"
import { isLocale, locales } from "@/lib/i18n/config"

const dict = async () => getAdminDict(await getAdminLang())

export type FormState = { ok?: boolean; error?: string; message?: string } | null

/* ── Sesi ─────────────────────────────────────────────────────────── */

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const username = String(form.get("username") ?? "")
  const password = String(form.get("password") ?? "")
  if (!checkCredentials(username, password)) {
    // jeda kecil agar tebak-tebakan password lambat
    await new Promise((r) => setTimeout(r, 700))
    return { error: (await dict()).wrongLogin }
  }
  await createSession(username)
  redirect("/admin")
}

export async function logout() {
  await destroySession()
  redirect("/admin/login")
}

/* ── Artikel ──────────────────────────────────────────────────────── */

function refresh(slug?: string) {
  for (const l of locales) {
    revalidatePath(`/${l}`)
    revalidatePath(`/${l}/blog`)
    if (slug) revalidatePath(`/${l}/blog/${slug}`)
  }
}

const field = (form: FormData, key: string) => String(form.get(key) ?? "").trim()

const isImageUrl = (v: string) => !v || /^\/blog\/uploads\/[\w.-]+$/.test(v) || /^https:\/\/\S+$/.test(v)

export async function savePost(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin()
  const t = await dict()

  const original = field(form, "original") // slug lama ("" untuk artikel baru)
  const slug = field(form, "slug")
  const title = field(form, "title")
  const date = field(form, "date")
  const content = String(form.get("content") ?? "")
  const banner = field(form, "banner")
  const avatar = field(form, "authorAvatar")
  const authorName = field(form, "authorName")
  const lang = field(form, "lang")

  if (!title) return { error: t.errTitle }
  if (!SLUG_RE.test(slug)) return { error: t.errSlug }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: t.errDate }
  if (!authorName) return { error: t.errAuthor }
  if (!content.trim()) return { error: t.errEmpty }
  if (!isImageUrl(banner) || !isImageUrl(avatar)) return { error: t.errImage }
  if (slug !== original && getPost(slug)) return { error: t.errExists(slug) }

  const markdown = serialize({
    title,
    excerpt: field(form, "excerpt"),
    date,
    lang: isLocale(lang) ? lang : "en",
    banner: banner || undefined,
    draft: form.get("draft") === "on",
    author: { name: authorName, role: field(form, "authorRole") || undefined, avatar: avatar || undefined },
    content,
  })

  try {
    await writePost(slug, markdown)
    if (original && original !== slug) await removePost(original)
  } catch (e) {
    return { error: t.errSave((e as Error).message) }
  }

  refresh(slug)
  if (original !== slug) redirect(`/admin/posts/${slug}?saved=1`)
  return {
    ok: true,
    message: storageMode() === "github" ? t.savedGithub : t.saved,
  }
}

export async function deletePost(form: FormData) {
  await requireAdmin()
  const slug = field(form, "slug")
  if (SLUG_RE.test(slug)) {
    await removePost(slug)
    refresh(slug)
  }
  redirect("/admin?deleted=1")
}

/* ── Gambar ───────────────────────────────────────────────────────── */

export async function uploadImage(form: FormData): Promise<{ url?: string; error?: string }> {
  await requireAdmin()
  const file = form.get("file")
  if (!(file instanceof File) || !file.size) return { error: "No file selected." }
  try {
    return { url: await saveImage(file) }
  } catch (e) {
    return { error: (e as Error).message }
  }
}
