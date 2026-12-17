/**
 * Brújula in two languages, from one application.
 *
 * There is no library here on purpose: route-based i18n means a second copy
 * of every route (`/[locale]/...`), which is exactly what we are not doing.
 * The language is a cookie, read on the server for `<html lang>` and handed
 * to each page's React island as its first value.
 *
 * Every marketplace screen is a React island, so a React context reaches all
 * of the translatable text. Astro-rendered pages (the code review screens)
 * use the same dictionaries through `translate` in @/lib/i18n/translate.
 *
 * Keys are flat and dotted (`home.title`) rather than nested. Flat means
 * `en` can be typed as `typeof es`, and TypeScript then refuses to compile a
 * dictionary that is missing a key or has invented one — which is the failure
 * this kind of file always has, and the only one worth spending types on.
 */

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { LANDING_URL } from "@/lib/env"
import { DEFAULT_LANG, langCookieDomain, langCookieWrites, type Lang } from "@/lib/i18n/lang"
import { translator, type Key, type Vars } from "@/lib/i18n/translate"

// Re-exported so screens have one import to remember. The definitions live in
// @/lib/i18n/lang because server code reads the cookie and has no use for React.
export { LANGS, LANG_COOKIE, DEFAULT_LANG, normaliseLang, type Lang } from "@/lib/i18n/lang"

export type { Dict, Key } from "@/lib/i18n/translate"

type I18n = {
  lang: Lang
  setLang: (l: Lang) => void
  /** A single string. Missing key → the key itself, loud in dev, never blank. */
  t: (key: Key, vars?: Vars) => string
  /** A list of strings, for bulleted content. */
  tl: (key: Key, vars?: Vars) => string[]
}

const I18nContext = createContext<I18n | null>(null)

export function I18nProvider({
  initial,
  reloadOnChange = false,
  children,
}: {
  initial: Lang
  /**
   * Reload the page after a change. For pages whose text is rendered on the
   * server (the code review screens): React can only re-render what it owns.
   */
  reloadOnChange?: boolean
  children: ReactNode
}) {
  const [lang, setLangState] = useState<Lang>(initial)

  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    // A year, and `SameSite=Lax` so it survives normal navigation without
    // being sent on cross-site requests. Shared with the landing on
    // agentbrujula.com, so both sides open in the language last picked on
    // either. No endpoint: the server only ever reads this.
    for (const write of langCookieWrites(next, langCookieDomain(window.location.hostname, LANDING_URL))) {
      document.cookie = write
    }
    // The server set `lang` on the first render; keep it true after a change
    // without a reload, because screen readers and the browser's own
    // translation prompt both read it live.
    document.documentElement.lang = next
    if (reloadOnChange) window.location.reload()
  }, [reloadOnChange])

  const value = useMemo<I18n>(() => ({ lang, setLang, ...translator(lang) }), [lang, setLang])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

/**
 * The hook every screen uses.
 *
 * Outside a provider it falls back to Spanish rather than throwing. Several
 * component tests render a single component with no wrapper, and a hook that
 * throws there would turn "this button is missing" into "cannot read context"
 * — a worse message for the same failure.
 */
export function useI18n(): I18n {
  const ctx = useContext(I18nContext)
  if (ctx) return ctx
  return { lang: DEFAULT_LANG, setLang: () => {}, ...translator(DEFAULT_LANG) }
}

/** Shorthand for the common case: `const t = useT()`. */
export function useT() {
  return useI18n().t
}
