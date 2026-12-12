import "server-only"
import { cookies } from "next/headers"
import { LOCALE_COOKIE, defaultLocale, isLocale, type Locale } from "./config"

/** Bahasa UI admin dari cookie "lang". Panggil di dalam <Suspense> (membaca cookie). */
export async function getAdminLang(): Promise<Locale> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value
  return isLocale(v) ? v : defaultLocale
}
