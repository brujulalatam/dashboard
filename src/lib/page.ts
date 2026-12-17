/**
 * What a page hands to its React island. Server only.
 */

import type { AstroCookies } from "astro"
import { LANG_COOKIE, normaliseLang, type Lang } from "@/lib/i18n/lang"

/** The language of this request, from the cookie the switch writes. */
export function requestLang(cookies: AstroCookies): Lang {
  return normaliseLang(cookies.get(LANG_COOKIE)?.value)
}

/** Language and location, so the island renders the same on both sides. */
export function pageProps(context: { url: URL; cookies: AstroCookies }) {
  return {
    lang: requestLang(context.cookies),
    pathname: context.url.pathname,
    search: context.url.search,
  }
}
