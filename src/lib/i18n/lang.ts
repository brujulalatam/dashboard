/**
 * The language itself, without React.
 *
 * Split out because the server reads the cookie (for `<html lang>`) and has
 * no use for React. Everything here is plain data and pure functions, so both
 * sides can import it.
 */

export type Lang = "es" | "en"

export const LANGS: Lang[] = ["es", "en"]

/**
 * Where the choice lives.
 *
 * A cookie rather than localStorage because the server has to know the
 * language to emit `<html lang>` in the first byte. Read from localStorage,
 * the language is only known after hydration, and the page shows one
 * language for an instant before swapping — a visible flicker, and this
 * iteration exists to remove those.
 *
 * The landing (agentbrujula.com) writes the same cookie for the whole
 * domain, so a language picked there is the dashboard's first language too,
 * and a switch here writes it back for the whole domain (see
 * `langCookieDomain`).
 */
export const LANG_COOKIE = "lang"
export const DEFAULT_LANG: Lang = "es"

/**
 * The domain the language cookie is shared on: the landing's host (without
 * `www.`) when this page is that host or one of its subdomains, as
 * app.agentbrujula.com is of agentbrujula.com. Null elsewhere (localhost, a
 * preview host), where the cookie stays on the page's own host.
 */
export function langCookieDomain(hostname: string, landingUrl: string): string | null {
  let landing: string
  try {
    landing = new URL(landingUrl).hostname.replace(/^www\./, "")
  } catch {
    return null
  }
  if (!landing.includes(".")) return null
  return hostname === landing || hostname.endsWith(`.${landing}`) ? landing : null
}

/**
 * The `document.cookie` writes for a language switch. With a shared domain,
 * a host-only `lang` left by an older version is expired first: two cookies
 * with one name would reach the server in an order nobody chose.
 */
export function langCookieWrites(lang: Lang, domain: string | null): string[] {
  const base = `path=/; max-age=31536000; SameSite=Lax`
  if (!domain) return [`${LANG_COOKIE}=${lang}; ${base}`]
  return [`${LANG_COOKIE}=; path=/; max-age=0; SameSite=Lax`, `${LANG_COOKIE}=${lang}; ${base}; domain=${domain}`]
}

/** Anything that is not a language we have falls back to Spanish. */
export function normaliseLang(value: string | undefined | null): Lang {
  return value === "en" ? "en" : DEFAULT_LANG
}
