/* Bahasa situs. URL selalu berawalan bahasa: /en/..., /id/... */
export const locales = ["en", "id"] as const
export type Locale = (typeof locales)[number]
export const defaultLocale: Locale = "en"
export const LOCALE_COOKIE = "lang"

export const isLocale = (v: string | undefined | null): v is Locale => !!v && (locales as readonly string[]).includes(v)

export const localeNames: Record<Locale, string> = { en: "English", id: "Bahasa Indonesia" }
export const intlLocale: Record<Locale, string> = { en: "en-US", id: "id-ID" }
export const ogLocale: Record<Locale, string> = { en: "en_US", id: "id_ID" }

/** "/blog" -> "/id/blog" */
export const href = (lang: Locale, path = "/") => `/${lang}${path === "/" ? "" : path}`

/** Ganti awalan bahasa di path yang sedang dibuka. */
export function switchLocalePath(pathname: string, to: Locale) {
  const parts = pathname.split("/")
  if (isLocale(parts[1])) parts[1] = to
  else parts.splice(1, 0, to)
  return parts.join("/") || `/${to}`
}

export function formatDate(iso: string, lang: Locale) {
  const d = new Date(`${iso}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(intlLocale[lang], { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })
}
