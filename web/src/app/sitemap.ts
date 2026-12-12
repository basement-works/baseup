import type { MetadataRoute } from "next"
import { listPosts } from "@/lib/blog/posts"
import { locales } from "@/lib/i18n/config"
import { site } from "@/lib/site"

export default function sitemap(): MetadataRoute.Sitemap {
  const alt = (path: string) => ({ languages: Object.fromEntries(locales.map((l) => [l, `${site.url}/${l}${path}`])) })
  return [
    ...locales.flatMap((l) => [
      { url: `${site.url}/${l}`, changeFrequency: "monthly" as const, priority: 1, alternates: alt("") },
      { url: `${site.url}/${l}/blog`, changeFrequency: "weekly" as const, priority: 0.7, alternates: alt("/blog") },
      { url: `${site.url}/${l}/changelog`, changeFrequency: "monthly" as const, priority: 0.6, alternates: alt("/changelog") },
    ]),
    ...listPosts().map((p) => ({ url: `${site.url}/${p.lang}/blog/${p.slug}`, lastModified: p.date, priority: 0.6 })),
  ]
}
