import { LOCALE_COOKIE, type Locale } from "./config"

/** Ingat pilihan bahasa (dibaca proxy & admin). */
export function rememberLocale(l: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`
}
