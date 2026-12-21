/**
 * The colour theme, without React.
 *
 * Like the language, the choice lives in a cookie so the server can put it
 * on `<html data-theme>` in the first byte: no light flash before a dark
 * page. "system" (the default) leaves the attribute off and the stylesheet
 * follows the operating system (`color-scheme: light dark` with
 * `light-dark()` tokens, `src/styles/theme.css`).
 */

export type Theme = "light" | "dark" | "system"

export const THEMES: Theme[] = ["light", "dark", "system"]

export const THEME_COOKIE = "brujula_theme"
export const DEFAULT_THEME: Theme = "system"

/** Anything that is not a theme we have follows the system. */
export function normaliseTheme(value: string | undefined | null): Theme {
  return value === "light" || value === "dark" ? value : DEFAULT_THEME
}

/** The `data-theme` attribute for a choice: none for "system". */
export function themeAttribute(theme: Theme): "light" | "dark" | undefined {
  return theme === "system" ? undefined : theme
}

/** The `document.cookie` write for a choice. A year, the whole host, readable by the server. */
export function themeCookieWrite(theme: Theme): string {
  return `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; SameSite=Lax`
}

/** Apply a choice to the open page at once, and remember it. Browser only. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement
  const attribute = themeAttribute(theme)
  if (attribute) root.setAttribute("data-theme", attribute)
  else root.removeAttribute("data-theme")
  document.cookie = themeCookieWrite(theme)
}
