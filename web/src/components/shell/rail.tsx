"use client"

import * as React from "react"
import { motion } from "motion/react"
import { GithubIcon } from "@/components/brand/mark"
import { LogoMark, TILE } from "@/components/brand/glyph"
import { useScrollTo, useTheme } from "@/components/providers"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { nav, site } from "@/lib/site"
import { cn } from "@/lib/utils"
import { DownloadButton } from "@/components/kit/buttons"
import { RailIcon, type RailIconName } from "./rail-icons"

/** Seksi yang sedang terlihat. */
function useActiveSection() {
  const [active, setActive] = React.useState<string>("top")
  React.useEffect(() => {
    const els = nav.map((n) => document.getElementById(n.id)).filter(Boolean) as HTMLElement[]
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id)
      },
      { rootMargin: "-45% 0px -50% 0px" },
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])
  return active
}

function RailButton({
  label,
  onClick,
  active,
  children,
  href,
}: {
  label: string
  onClick?: () => void
  active?: boolean
  children: React.ReactNode | ((s: { hot: boolean; play: number }) => React.ReactNode)
  href?: string
}) {
  const [hot, setHot] = React.useState(false)
  const [play, setPlay] = React.useState(0)
  const enter = () => {
    setHot(true)
    setPlay((p) => p + 1)
  }
  const leave = () => setHot(false)
  const events = { onMouseEnter: enter, onMouseLeave: leave, onFocus: enter, onBlur: leave }
  const cls = cn(
    "relative grid size-16 place-items-center bg-panel text-muted-foreground transition-colors duration-200 hover:bg-panel-2 hover:text-foreground",
    active && "text-foreground",
  )
  const inner = (
    <>
      {active && (
        <motion.span
          layoutId="rail-active"
          className="absolute inset-y-0 left-0 w-[3px] bg-primary"
          transition={{ type: "spring", stiffness: 420, damping: 36 }}
        />
      )}
      {typeof children === "function" ? children({ hot, play }) : children}
    </>
  )
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {href ? (
          <a href={href} aria-label={label} className={cls} target="_blank" rel="noreferrer" {...events}>
            {inner}
          </a>
        ) : (
          <button type="button" aria-label={label} onClick={onClick} className={cls} {...events}>
            {inner}
          </button>
        )}
      </TooltipTrigger>
      <TooltipContent side="right" className="label rounded-none">
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

/** Blok logo: tile ikon aplikasi di skala pas piksel, tutup terangkat saat hover. */
function LogoBlock({ className, size }: { className: string; size: number }) {
  const scrollTo = useScrollTo()
  const [hot, setHot] = React.useState(false)
  return (
    <button
      type="button"
      onClick={() => scrollTo("top")}
      onMouseEnter={() => setHot(true)}
      onMouseLeave={() => setHot(false)}
      onFocus={() => setHot(true)}
      onBlur={() => setHot(false)}
      aria-label="Baseup, back to top"
      className={className}
      style={{ background: TILE }}
    >
      <LogoMark width={size === 64 ? 30 : 22} box={size} hot={hot} />
    </button>
  )
}

export function Rail() {
  const active = useActiveSection()
  const scrollTo = useScrollTo()
  const { theme, toggle } = useTheme()
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-16 flex-col gap-(--gap) bg-background md:flex">
      <LogoBlock size={64} className="relative block size-16 shrink-0" />
      <nav className="flex flex-col gap-(--gap)">
        {nav.map((n, i) => (
          <RailButton key={n.id} label={n.label} active={active === n.id} onClick={() => scrollTo(n.id)}>
            {({ hot, play }) => (
              <RailIcon name={n.id as RailIconName} active={active === n.id} hot={hot} play={play} delay={0.15 + i * 0.07} />
            )}
          </RailButton>
        ))}
      </nav>
      <div className="flex-1 bg-panel" />
      <RailButton label={theme === "dark" ? "Light theme" : "Dark theme"} onClick={toggle}>
        {({ hot, play }) => (
          <RailIcon name={theme === "dark" ? "theme-dark" : "theme-light"} hot={hot} play={play} delay={0.6} />
        )}
      </RailButton>
      <RailButton label="Source code" href={site.repo}>
        <GithubIcon className="size-[18px]" />
      </RailButton>
    </aside>
  )
}

/** Bar atas: progres scroll di desktop, navigasi ringkas di mobile. */
export function TopBar() {
  const scrollTo = useScrollTo()
  const { theme, toggle } = useTheme()
  const active = useActiveSection()
  const current = nav.find((n) => n.id === active)
  return (
    <header className="sticky top-0 z-30 flex h-12 gap-(--gap) bg-background pb-(--gap) md:h-14">
      <LogoBlock size={44} className="relative block size-11 shrink-0 md:hidden" />
      <div className="flex min-w-0 flex-1 items-center justify-between gap-4 bg-panel px-3 md:px-4">
        <div className="label flex min-w-0 items-center gap-2 text-muted-foreground">
          <span className="text-foreground">Baseup</span>
          <span className="hidden sm:inline">/ {site.maker}</span>
          <span className="text-dim">/</span>
          <span className="truncate text-primary">{current?.label}</span>
        </div>
        <span className="label hidden text-dim lg:inline">
          v{site.version} · Windows 10/11 · 64-bit
        </span>
      </div>
      <button
        type="button"
        onClick={toggle}
        aria-label={theme === "dark" ? "Light theme" : "Dark theme"}
        className="grid w-12 shrink-0 place-items-center bg-panel text-muted-foreground md:hidden"
      >
        <RailIcon name={theme === "dark" ? "theme-dark" : "theme-light"} />
      </button>
      <div className="hidden md:block">
        <DownloadButton className="h-[52px]" label="Download" />
      </div>
    </header>
  )
}
