"use client"

import * as React from "react"
import { LucideProvider } from "lucide-react"

type Theme = "light" | "dark"
const ThemeCtx = React.createContext<{ theme: Theme; toggle: () => void }>({
  theme: "light",
  toggle: () => {},
})
export const useTheme = () => React.useContext(ThemeCtx)

/** Dijalankan sebelum render agar tema tidak berkedip. Default mengikuti sistem. */
export const themeScript = `(()=>{try{var t=localStorage.getItem("theme");if(!t)t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.classList.toggle("dark",t==="dark")}catch(e){}})()`

// Sumber kebenaran tema = kelas "dark" di <html> (diatur themeScript sebelum render).
const subscribe = (cb: () => void) => {
  const mo = new MutationObserver(cb)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
  return () => mo.disconnect()
}
const readTheme = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light")

function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = React.useSyncExternalStore(subscribe, readTheme, () => "light" as Theme)
  const toggle = React.useCallback(() => {
    const next = readTheme() === "dark" ? "light" : "dark"
    document.documentElement.classList.toggle("dark", next === "dark")
    try {
      localStorage.setItem("theme", next)
    } catch {}
  }, [])
  return <ThemeCtx.Provider value={{ theme, toggle }}>{children}</ThemeCtx.Provider>
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <LucideProvider strokeWidth={1.75}>{children}</LucideProvider>
    </ThemeProvider>
  )
}
