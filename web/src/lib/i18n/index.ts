import { en, type Dict } from "./en"
import { id } from "./id"
import type { Locale } from "./config"

export * from "./config"
export type { Dict }

const dicts: Record<Locale, Dict> = { en, id }
export const getDict = (lang: Locale): Dict => dicts[lang]

/** "Baseup {v} is out" + { v: "1.8.2" } */
export const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`))
