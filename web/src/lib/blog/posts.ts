import "server-only"
import fs from "node:fs"
import path from "node:path"
import matter from "gray-matter"
import { marked } from "marked"
import { isLocale, type Locale } from "@/lib/i18n/config"

/*
  Artikel blog = file Markdown di web/content/blog/<slug>.md dengan front matter:
    title, excerpt, date (YYYY-MM-DD), lang (en | id), banner, draft, author: { name, role, avatar }
  Dibaca secara sinkron saat render, sehingga halaman blog ikut diprerender statis.
*/

export type Author = { name: string; role?: string; avatar?: string }

export type Post = {
  slug: string
  title: string
  excerpt: string
  date: string
  lang: Locale
  banner?: string
  draft: boolean
  author: Author
  content: string
  readingMinutes: number
}

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

// cwd = folder web (build, Vercel) atau root repo (dev dijalankan dari root)
export const CONTENT_DIR =
  [path.join(process.cwd(), "content/blog"), path.join(process.cwd(), "web/content/blog")].find((d) => fs.existsSync(d)) ??
  path.join(process.cwd(), "content/blog")

const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : v instanceof Date ? v.toISOString().slice(0, 10) : fallback)

function parse(slug: string, raw: string): Post {
  const { data, content } = matter(raw)
  const author = (data.author ?? {}) as Record<string, unknown>
  const words = content.split(/\s+/).filter(Boolean).length
  return {
    slug,
    title: str(data.title, slug),
    excerpt: str(data.excerpt),
    date: str(data.date, "1970-01-01"),
    lang: isLocale(str(data.lang)) ? (str(data.lang) as Locale) : "en",
    banner: str(data.banner) || undefined,
    draft: data.draft === true,
    author: { name: str(author.name, "Basement Works"), role: str(author.role) || undefined, avatar: str(author.avatar) || undefined },
    content: content.trim(),
    readingMinutes: Math.max(1, Math.round(words / 220)),
  }
}

export function getPost(slug: string): Post | null {
  if (!SLUG_RE.test(slug)) return null
  try {
    return parse(slug, fs.readFileSync(path.join(CONTENT_DIR, `${slug}.md`), "utf8"))
  } catch {
    return null
  }
}

export function listPosts({ includeDrafts = false, lang }: { includeDrafts?: boolean; lang?: Locale } = {}): Post[] {
  let files: string[] = []
  try {
    files = fs.readdirSync(CONTENT_DIR).filter((f) => f.endsWith(".md"))
  } catch {
    return []
  }
  return files
    .map((f) => getPost(f.slice(0, -3)))
    .filter((p): p is Post => !!p && (includeDrafts || !p.draft) && (!lang || p.lang === lang))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.title.localeCompare(b.title)))
}

export function renderMarkdown(md: string): string {
  return marked.parse(md, { async: false, gfm: true })
}

/** Front matter + isi -> teks file .md */
export function serialize(p: Omit<Post, "slug" | "readingMinutes">): string {
  const author: Author = { name: p.author.name }
  if (p.author.role) author.role = p.author.role
  if (p.author.avatar) author.avatar = p.author.avatar
  const data: Record<string, unknown> = { title: p.title, excerpt: p.excerpt, date: p.date, lang: p.lang, author, draft: p.draft }
  if (p.banner) data.banner = p.banner
  return matter.stringify(`\n${p.content.trim()}\n`, data)
}
