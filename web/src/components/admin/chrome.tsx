"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { ExternalLink, LogOut, Moon, Sun } from "lucide-react"
import { logout } from "@/app/admin/actions"
import { useAdmin } from "@/components/admin/i18n"
import { Logo } from "@/components/brand/mark"
import { useTheme } from "@/components/providers"
import { rememberLocale } from "@/lib/i18n/client"
import { Flag } from "@/components/flag"
import { locales, type Locale } from "@/lib/i18n/config"
import { cn } from "@/lib/utils"

const ghost =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"

/** Bilah atas halaman admin. */
export function AdminBar({ children }: { children?: React.ReactNode }) {
  const { lang, t } = useAdmin()
  const { theme, toggle } = useTheme()
  const router = useRouter()

  const setLang = (l: Locale) => {
    if (l === lang) return
    rememberLocale(l)
    router.refresh()
  }

  return (
    <header className="sticky top-0 z-40 border-b bg-background">
      <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-3 px-4 sm:px-5">
        <Link href="/admin" className="flex shrink-0 items-center gap-2.5">
          <Logo />
          <span className="hidden rounded-full border px-2 py-0.5 font-mono text-[10.5px] tracking-[0.08em] text-muted-foreground uppercase sm:inline">
            {t.admin}
          </span>
        </Link>
        <div className="ml-auto flex min-w-0 items-center gap-1">
          {children}
          <div role="group" aria-label={t.language} className="ml-1 flex h-8 shrink-0 items-center rounded-md border p-0.5">
            {locales.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={l === lang}
                onClick={() => setLang(l)}
                className={cn(
                  "flex h-full items-center gap-1.5 rounded-[5px] px-2 font-mono text-[11px] font-medium tracking-[0.06em] uppercase transition-colors",
                  l === lang ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Flag lang={l} className={l === lang ? "" : "opacity-60"} />
                {l}
              </button>
            ))}
          </div>
          <button type="button" onClick={toggle} aria-label={theme === "dark" ? t.themeLight : t.themeDark} title={theme === "dark" ? t.themeLight : t.themeDark} className={cn(ghost, "w-8 justify-center px-0")}>
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <Link href={`/${lang}/blog`} target="_blank" className={cn(ghost, "hidden md:inline-flex")}>
            {t.viewBlog} <ExternalLink className="size-3.5" />
          </Link>
          <form action={logout}>
            <button type="submit" className={ghost} aria-label={t.signOut} title={t.signOut}>
              <LogOut className="size-3.5" />
              <span className="hidden md:inline">{t.signOut}</span>
            </button>
          </form>
        </div>
      </div>
    </header>
  )
}

export function NotConfigured() {
  const { t } = useAdmin()
  return (
    <div className="mx-auto max-w-md px-6 py-24">
      <Logo />
      <h1 className="mt-8 text-[22px] font-semibold tracking-[-0.02em]">{t.notSetTitle}</h1>
      <p className="mt-3 text-[14.5px] leading-[1.6] text-muted-foreground">{t.notSetBody}</p>
    </div>
  )
}
