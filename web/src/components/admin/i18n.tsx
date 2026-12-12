"use client"

import { createContext, useContext } from "react"
import { getAdminDict } from "@/lib/i18n/admin"
import type { Locale } from "@/lib/i18n/config"

const Ctx = createContext<Locale>("en")

export function AdminLang({ lang, children }: { lang: Locale; children: React.ReactNode }) {
  return (
    <Ctx.Provider value={lang}>
      <div lang={lang}>{children}</div>
    </Ctx.Provider>
  )
}

export function useAdmin() {
  const lang = useContext(Ctx)
  return { lang, t: getAdminDict(lang) }
}
