"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Menu, Moon, Sun, X } from "lucide-react"
import { GithubIcon, Logo } from "@/components/brand/mark"
import { useTheme } from "@/components/providers"
import { ButtonLink } from "@/components/site/ui"
import { href, locales, switchLocalePath, type Dict, type Locale } from "@/lib/i18n"
import { rememberLocale } from "@/lib/i18n/client"
import { Flag } from "@/components/flag"
import { site } from "@/lib/site"
import { cn } from "@/lib/utils"

type Item = { key: string; href: string; label: string; section?: string }

const buildItems = (lang: Locale, t: Dict["nav"]): Item[] => [
  { key: "how", href: `${href(lang)}#how-it-works`, label: t.how, section: "how-it-works" },
  { key: "features", href: `${href(lang)}#features`, label: t.features, section: "features" },
  { key: "targets", href: `${href(lang)}#targets`, label: t.targets, section: "targets" },
  { key: "faq", href: `${href(lang)}#faq`, label: t.faq, section: "faq" },
  { key: "blog", href: href(lang, "/blog"), label: t.blog },
  { key: "changelog", href: href(lang, "/changelog"), label: t.changelog },
]

/** Item aktif: halaman (blog, changelog) atau section yang sedang terlihat di beranda. */
function useActive(lang: Locale, items: Item[]) {
  const pathname = usePathname()
  const isHome = pathname === `/${lang}`
  const [section, setSection] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!isHome) return
    const els = items.flatMap((i) => (i.section ? [document.getElementById(i.section)] : [])).filter((e): e is HTMLElement => !!e)
    const seen = new Map<string, boolean>()
    // section yang melewati garis 40% dari atas layar dianggap aktif
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting)
        setSection(els.find((el) => seen.get(el.id))?.id ?? null)
      },
      { rootMargin: "-40% 0px -59% 0px" },
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [isHome, items])

  if (pathname.startsWith(`/${lang}/blog`)) return "blog"
  if (pathname.startsWith(`/${lang}/changelog`)) return "changelog"
  if (!isHome) return null
  return items.find((i) => i.section && i.section === section)?.key ?? null
}

/** true saat bilah header berada di atas section gelap (data-header-theme="dark"). */
function useOverDark() {
  const [dark, setDark] = React.useState(false)
  React.useEffect(() => {
    let raf = 0
    const check = () => {
      raf = 0
      const y = 32 // tengah tinggi header
      const hit = Array.from(document.querySelectorAll<HTMLElement>("[data-header-theme='dark']")).some((el) => {
        const r = el.getBoundingClientRect()
        return r.top <= y && r.bottom >= y
      })
      setDark(hit)
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check)
    }
    check()
    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onScroll)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onScroll)
    }
  }, [])
  return dark
}

export function Header({ lang, t, ui }: { lang: Locale; t: Dict["nav"]; ui: Dict["ui"] }) {
  const { theme, toggle } = useTheme()
  const items = React.useMemo(() => buildItems(lang, t), [lang, t])
  const active = useActive(lang, items)
  const overDark = useOverDark()
  const pathname = usePathname()
  const [open, setOpen] = React.useState(false)

  // posisi garis aktif diukur dari link yang aktif
  const navRef = React.useRef<HTMLElement>(null)
  const [bar, setBar] = React.useState<{ x: number; w: number } | null>(null)
  React.useLayoutEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const place = () => {
      const el = active ? nav.querySelector<HTMLElement>(`[data-key="${active}"]`) : null
      setBar(el ? { x: el.offsetLeft, w: el.offsetWidth } : null)
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(nav)
    return () => ro.disconnect()
  }, [active])

  // tutup menu mobile saat pindah halaman
  const [lastPath, setLastPath] = React.useState(pathname)
  if (lastPath !== pathname) {
    setLastPath(pathname)
    setOpen(false)
  }

  // menu mobile layar penuh: kunci scroll halaman, tutup dengan Esc atau saat layar melebar ke desktop
  React.useEffect(() => {
    if (!open) return
    const prev = document.documentElement.style.overflow
    document.documentElement.style.overflow = "hidden"
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    const mq = window.matchMedia("(min-width: 64rem)")
    const onMq = () => mq.matches && setOpen(false)
    window.addEventListener("keydown", onKey)
    mq.addEventListener("change", onMq)
    return () => {
      document.documentElement.style.overflow = prev
      window.removeEventListener("keydown", onKey)
      mq.removeEventListener("change", onMq)
    }
  }, [open])

  // ganti bahasa = ganti root layout (<html lang>), jadi muat ulang penuh; posisi section tetap lewat hash
  const switchLocale = (to: Locale) => {
    if (to === lang) return
    rememberLocale(to)
    window.location.assign(switchLocalePath(pathname, to) + window.location.hash)
  }

  const iconBtn =
    "grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&_svg]:size-[18px]"

  return (
    <header
      className={cn(
        "sticky top-0 z-50 border-b bg-background text-foreground transition-[background-color,border-color,color] duration-300 ease-out",
        overDark && "dark",
      )}
    >
      <div className="flex h-16 items-center gap-4 px-4 sm:gap-8 sm:px-5 md:px-14">
        <Link href={href(lang)} className="shrink-0 rounded-sm" aria-label={ui.home}>
          <Logo />
        </Link>

        <nav ref={navRef} className="relative hidden h-full items-stretch gap-7 lg:flex" aria-label="Main">
          {items.map((n) => {
            const on = active === n.key
            return (
              <Link
                key={n.key}
                href={n.href}
                data-key={n.key}
                aria-current={on ? (n.section ? "location" : "page") : undefined}
                className={cn(
                  "relative flex items-center text-[14.5px] whitespace-nowrap transition-colors duration-200",
                  on ? "text-foreground" : "text-foreground/65 hover:text-foreground",
                )}
              >
                {n.label}
              </Link>
            )
          })}
          {/* penanda aktif: satu garis yang bergeser (transform saja, murah untuk GPU) */}
          <span
            aria-hidden
            className="pointer-events-none absolute -bottom-px left-0 h-[2px] w-px origin-left rounded-full bg-foreground transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
            style={bar ? { transform: `translateX(${bar.x}px) scaleX(${bar.w})`, opacity: 1 } : { opacity: 0 }}
          />
        </nav>

        <div className="ml-auto flex items-center gap-0.5 sm:gap-1">
          <LocaleToggle lang={lang} label={ui.language} onPick={switchLocale} />
          <button type="button" onClick={toggle} aria-label={theme === "dark" ? ui.themeLight : ui.themeDark} title={theme === "dark" ? ui.themeLight : ui.themeDark} className={iconBtn}>
            {theme === "dark" ? <Sun /> : <Moon />}
          </button>
          <a href={site.repo} aria-label="GitHub" className={cn(iconBtn, "hidden sm:grid")}>
            <GithubIcon className="size-[18px]" />
          </a>
          <ButtonLink href={site.download} className="ml-2 hidden h-9 px-3.5 text-[13.5px] sm:inline-flex">
            {ui.download}
          </ButtonLink>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? ui.close : ui.menu}
            className={cn(iconBtn, "text-foreground lg:hidden [&_svg]:size-5")}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>

        {open ? (
          <nav
            id="mobile-nav"
            aria-label="Main"
            className="menu-in fixed inset-x-0 top-[65px] bottom-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-background px-4 sm:px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] lg:hidden"
          >
            <ul>
              {items.map((n, i) => (
                <li
                  key={n.key}
                  className="menu-item-in border-b"
                  style={{ animationDelay: `${30 * i}ms` }}
                >
                  <Link
                    href={n.href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex h-14 items-center justify-between text-[17px] tracking-[-0.01em]",
                      active === n.key ? "font-medium text-foreground" : "text-foreground/75",
                    )}
                  >
                    {n.label}
                    {active === n.key ? <span className="size-1.5 rounded-full bg-brand" /> : null}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-auto grid grid-cols-[1fr_auto] gap-2 pt-8">
              <ButtonLink href={site.download} className="h-11">
                {ui.downloadWindows}
              </ButtonLink>
              <ButtonLink href={site.repo} variant="outline" className="h-11 w-11 px-0" aria-label="GitHub">
                <GithubIcon />
              </ButtonLink>
            </div>
          </nav>
        ) : null}
    </header>
  )
}

/** Saklar EN | ID dengan penanda yang bergeser. */
function LocaleToggle({ lang, label, onPick }: { lang: Locale; label: string; onPick: (l: Locale) => void }) {
  const i = locales.indexOf(lang)
  return (
    <div role="group" aria-label={label} className="relative mr-1 grid h-8 shrink-0 grid-cols-2 items-center rounded-md border p-0.5">
      <span
        aria-hidden
        className="absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-[5px] bg-accent transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
        style={{ transform: `translateX(${i * 100}%)` }}
      />
      {locales.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={l === lang}
          onClick={() => onPick(l)}
          className={cn(
            "relative flex h-full items-center justify-center gap-1.5 rounded-[5px] px-1.5 font-mono text-[11px] font-medium tracking-[0.06em] uppercase transition-colors sm:px-2",
            l === lang ? "text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Flag lang={l} className={cn("transition-opacity", l === lang ? "opacity-100" : "opacity-60")} />
          {l}
        </button>
      ))}
    </div>
  )
}
