/**
 * Lookups without React, for code that renders on the server (Astro pages
 * and endpoints) and for the React provider, which builds on these.
 */

import { en } from "@/lib/i18n/en"
import { es } from "@/lib/i18n/es"
import { DEFAULT_LANG, type Lang } from "@/lib/i18n/lang"

/** Spanish is the source dictionary; English is checked against its keys. */
export type Dict = typeof es
export type Key = keyof Dict
export type Vars = Record<string, string | number>

const DICTS: Record<Lang, Dict> = { es, en }

function interpolate(text: string, vars?: Vars): string {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  )
}

function lookup(lang: Lang, key: Key): string | readonly string[] | undefined {
  return DICTS[lang][key] ?? DICTS[DEFAULT_LANG][key]
}

/** A single string. Missing key → the key itself, loud in dev, never blank. */
export function translate(lang: Lang, key: Key, vars?: Vars): string {
  const found = lookup(lang, key)
  if (found === undefined) return key
  return interpolate(typeof found === "string" ? found : found.join(" "), vars)
}

/** A list of strings, for bulleted content. */
export function translateList(lang: Lang, key: Key, vars?: Vars): string[] {
  const found = lookup(lang, key)
  if (found === undefined) return []
  const list = typeof found === "string" ? [found] : found
  return list.map((item) => interpolate(item, vars))
}

/** `t` and `tl` bound to one language. */
export function translator(lang: Lang) {
  return {
    t: (key: Key, vars?: Vars) => translate(lang, key, vars),
    tl: (key: Key, vars?: Vars) => translateList(lang, key, vars),
  }
}
