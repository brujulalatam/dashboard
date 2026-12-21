/**
 * What a page hands to its React island. Server only.
 */

import type { AstroCookies } from "astro"
import { LANG_COOKIE, normaliseLang, type Lang } from "@/lib/i18n/lang"
import { THEME_COOKIE, normaliseTheme, type Theme } from "@/lib/theme"

/** The language of this request, from the cookie the switch writes. */
export function requestLang(cookies: AstroCookies): Lang {
  return normaliseLang(cookies.get(LANG_COOKIE)?.value)
}

/** The colour theme of this request, from the cookie the theme switch writes. */
export function requestTheme(cookies: AstroCookies): Theme {
  return normaliseTheme(cookies.get(THEME_COOKIE)?.value)
}

/** Language, theme and location, so the island renders the same on both sides. */
export function pageProps(context: { url: URL; cookies: AstroCookies }) {
  return {
    lang: requestLang(context.cookies),
    theme: requestTheme(context.cookies),
    pathname: context.url.pathname,
    search: context.url.search,
  }
}
