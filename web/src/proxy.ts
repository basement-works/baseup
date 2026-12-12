import { NextResponse, type NextRequest } from "next/server"
import { LOCALE_COOKIE, defaultLocale, isLocale, type Locale } from "@/lib/i18n/config"

/*
  Semua halaman situs berawalan bahasa (/en, /id). Alamat tanpa awalan
  (mis. "/" atau "/blog/x" dari tautan lama) diarahkan ke bahasa pilihan:
  cookie "lang" (dari tombol bahasa), lalu Accept-Language browser.
*/
function pickLocale(req: NextRequest): Locale {
  const saved = req.cookies.get(LOCALE_COOKIE)?.value
  if (isLocale(saved)) return saved
  const accept = req.headers.get("accept-language") ?? ""
  for (const part of accept.split(",")) {
    const code = part.split(";")[0].trim().toLowerCase().slice(0, 2)
    if (code === "id" || code === "in" || code === "ms") return "id"
    if (code === "en") return "en"
  }
  return defaultLocale
}

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl
  const first = pathname.split("/")[1]
  if (isLocale(first)) return NextResponse.next()

  const url = req.nextUrl.clone()
  url.pathname = `/${pickLocale(req)}${pathname === "/" ? "" : pathname}`
  return NextResponse.redirect(url)
}

export const config = {
  // lewati aset Next, admin, file statis (berekstensi), dan gambar metadata
  matcher: ["/((?!_next|admin|api|opengraph-image|twitter-image|apple-icon|icon|.*\\..*).*)"],
}
