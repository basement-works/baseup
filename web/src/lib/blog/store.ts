import "server-only"
import crypto from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { CONTENT_DIR, SLUG_RE } from "./posts"

/*
  Tempat menyimpan artikel & gambar dari halaman admin.
    - Lokal (dev, atau server dengan disk yang bisa ditulis): langsung ke
      web/content/blog/*.md dan web/public/blog/uploads/*.
    - GitHub (mis. di Vercel, disknya hanya-baca): commit file yang sama ke repo
      lewat GitHub API. Commit itu memicu deploy ulang, artikel tayang ±1 menit kemudian.
      Aktif bila GITHUB_TOKEN dan GITHUB_REPO diatur.
*/

const PUBLIC_DIR = path.join(path.dirname(path.dirname(CONTENT_DIR)), "public")
const UPLOAD_URL = "/blog/uploads"

const IMAGE_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
}
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

function github() {
  const token = process.env.GITHUB_TOKEN
  const repo = process.env.GITHUB_REPO // "owner/name"
  if (!token || !repo) return null
  return {
    token,
    repo,
    branch: process.env.GITHUB_BRANCH || "main",
    dir: (process.env.BLOG_REPO_DIR ?? "web").replace(/^\/+|\/+$/g, ""), // folder situs di dalam repo
  }
}

export const storageMode = () => (github() ? "github" : "local")

type GH = NonNullable<ReturnType<typeof github>>

async function gh(g: GH, method: string, file: string, body?: unknown) {
  const url = `https://api.github.com/repos/${g.repo}/contents/${[g.dir, file].filter(Boolean).join("/")}`
  const res = await fetch(method === "GET" ? `${url}?ref=${encodeURIComponent(g.branch)}` : url, {
    method,
    headers: {
      Authorization: `Bearer ${g.token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "baseup-blog-admin",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  })
  if (method === "GET" && res.status === 404) return null
  if (!res.ok) throw new Error(`GitHub ${method} ${file}: ${res.status} ${(await res.text()).slice(0, 200)}`)
  return res.json() as Promise<{ sha?: string }>
}

async function ghPut(g: GH, file: string, content: Buffer, message: string) {
  const existing = await gh(g, "GET", file)
  await gh(g, "PUT", file, { message, content: content.toString("base64"), branch: g.branch, sha: existing?.sha })
}

async function ghDelete(g: GH, file: string, message: string) {
  const existing = await gh(g, "GET", file)
  if (existing?.sha) await gh(g, "DELETE", file, { message, sha: existing.sha, branch: g.branch })
}

function assertSlug(slug: string) {
  if (!SLUG_RE.test(slug)) throw new Error("Slug may only contain lowercase letters, numbers and dashes.")
}

export async function writePost(slug: string, markdown: string) {
  assertSlug(slug)
  const g = github()
  if (g) return ghPut(g, `content/blog/${slug}.md`, Buffer.from(markdown, "utf8"), `blog: update ${slug}`)
  await fs.mkdir(CONTENT_DIR, { recursive: true })
  await fs.writeFile(path.join(CONTENT_DIR, `${slug}.md`), markdown, "utf8")
}

export async function removePost(slug: string) {
  assertSlug(slug)
  const g = github()
  if (g) return ghDelete(g, `content/blog/${slug}.md`, `blog: delete ${slug}`)
  await fs.rm(path.join(CONTENT_DIR, `${slug}.md`), { force: true })
}

/** Simpan gambar unggahan; mengembalikan URL publiknya. */
export async function saveImage(file: File): Promise<string> {
  const ext = IMAGE_TYPES[file.type]
  if (!ext) throw new Error("Only PNG, JPEG, WebP, GIF or AVIF images are allowed.")
  if (file.size > MAX_IMAGE_BYTES) throw new Error("Image is larger than 5 MB.")
  const name = `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(5).toString("hex")}.${ext}`
  const data = Buffer.from(await file.arrayBuffer())
  const g = github()
  if (g) await ghPut(g, `public/blog/uploads/${name}`, data, `blog: upload ${name}`)
  else {
    const dir = path.join(PUBLIC_DIR, "blog", "uploads")
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, name), data)
  }
  return `${UPLOAD_URL}/${name}`
}
