"use client"

import * as React from "react"
import { ReactLenis, useLenis, type LenisRef } from "lenis/react"
import { MotionConfig, cancelFrame, frame } from "motion/react"
import { LucideProvider } from "lucide-react"
import { TooltipProvider } from "@/components/ui/tooltip"

type Theme = "light" | "dark"
const ThemeCtx = React.createContext<{ theme: Theme; toggle: () => void }>({
  theme: "dark",
  toggle: () => {},
})
export const useTheme = () => React.useContext(ThemeCtx)

/** Dijalankan sebelum render agar tema tidak berkedip. */
export const themeScript = `(()=>{try{var t=localStorage.getItem("theme");if(!t)t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.classList.toggle("dark",t==="dark")}catch(e){document.documentElement.classList.add("dark")}})()`

function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = React.useState<Theme>("dark")
  React.useEffect(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light")
  }, [])
  const toggle = React.useCallback(() => {
    setTheme((t) => {
      const next = t === "dark" ? "light" : "dark"
      const apply = () => {
        document.documentElement.classList.toggle("dark", next === "dark")
        try {
          localStorage.setItem("theme", next)
        } catch {}
      }
      const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
      if (doc.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) doc.startViewTransition(apply)
      else apply()
      return next
    })
  }, [])
  return <ThemeCtx.Provider value={{ theme, toggle }}>{children}</ThemeCtx.Provider>
}

/** Scroll halus ke anchor lewat Lenis (dengan fallback). */
export function useScrollTo() {
  const lenis = useLenis()
  return React.useCallback(
    (id: string) => {
      const el = id === "top" ? 0 : document.getElementById(id)
      if (el === null) return
      if (lenis) lenis.scrollTo(el, { offset: id === "top" ? 0 : -24, duration: 1.1 })
      else if (el === 0) window.scrollTo({ top: 0, behavior: "smooth" })
      else el.scrollIntoView({ behavior: "smooth" })
      history.replaceState(null, "", id === "top" ? location.pathname : `#${id}`)
    },
    [lenis],
  )
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [reduced, setReduced] = React.useState(false)
  React.useEffect(() => setReduced(matchMedia("(prefers-reduced-motion: reduce)").matches), [])

  // Lenis digerakkan oleh frame loop Motion (bukan rAF sendiri), jadi posisi scroll
  // dan semua animasi Motion dihitung di frame yang sama: tidak ada frame yang telat.
  const lenisRef = React.useRef<LenisRef>(null)
  React.useEffect(() => {
    const update = (data: { timestamp: number }) => lenisRef.current?.lenis?.raf(data.timestamp)
    frame.update(update, true)
    return () => cancelFrame(update)
  }, [])

  return (
    // reducedMotion="user": animasi Motion (hero, reveal) ikut pengaturan kurangi gerak di OS
    <MotionConfig reducedMotion="user">
    <ThemeProvider>
      {/* garis ikon tetap 2px di layar, berapa pun ukuran ikonnya: tidak pudar di layar 1x */}
      <LucideProvider strokeWidth={2} nonScalingStroke>
        <TooltipProvider delayDuration={150}>
          {reduced ? (
            children
          ) : (
            <ReactLenis
              root
              ref={lenisRef}
              options={{ autoRaf: false, lerp: 0.1, wheelMultiplier: 1, smoothWheel: true, syncTouch: false }}
            >
              {children}
            </ReactLenis>
          )}
        </TooltipProvider>
      </LucideProvider>
    </ThemeProvider>
    </MotionConfig>
  )
}
