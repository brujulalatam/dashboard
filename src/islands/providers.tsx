/**
 * What every page's React island is wrapped in.
 *
 * Astro renders each page on the server and hydrates one React island per
 * page, so the providers a Next layout used to hold are applied here, once
 * per island: the language and the colour theme (from their cookies, read on
 * the server) and the current location (so `usePathname` agrees between
 * server and browser).
 */

import type { ComponentType, ReactNode } from "react"
import { AppShell } from "@/components/app-shell"
import { I18nProvider, type Lang } from "@/lib/i18n"
import { NavigationProvider } from "@/lib/navigation"
import { ThemeProvider } from "@/lib/theme-context"
import type { Theme } from "@/lib/theme"

/** Props every island receives from its page. */
export type PageProps = {
  lang: Lang
  /** The theme choice from the cookie; "system" when absent. */
  theme?: Theme
  pathname: string
  search: string
}

/** Islands rendered inside the application frame. */
export type AppPageProps = PageProps & {
  /** The signed-in wallet, or null for a visitor on a public screen. */
  address: string | null
}

export function Providers({
  lang,
  theme,
  pathname,
  search,
  reloadOnLangChange = false,
  children,
}: PageProps & { reloadOnLangChange?: boolean; children: ReactNode }) {
  return (
    <NavigationProvider pathname={pathname} search={search}>
      <I18nProvider initial={lang} reloadOnChange={reloadOnLangChange}>
        <ThemeProvider initial={theme}>{children}</ThemeProvider>
      </I18nProvider>
    </NavigationProvider>
  )
}

/** A screen inside the application frame: sidebar, topbar, escrow bar. */
export function appIsland(Screen: ComponentType) {
  function AppIsland({ address, ...page }: AppPageProps) {
    return (
      <Providers {...page}>
        <AppShell address={address}>
          <Screen />
        </AppShell>
      </Providers>
    )
  }
  AppIsland.displayName = `AppIsland(${Screen.displayName ?? Screen.name})`
  return AppIsland
}

/** A screen with its own frame (sign-in, sign-up, the 404). */
export function pageIsland(Screen: ComponentType) {
  function PageIsland(page: PageProps) {
    return (
      <Providers {...page}>
        <Screen />
      </Providers>
    )
  }
  PageIsland.displayName = `PageIsland(${Screen.displayName ?? Screen.name})`
  return PageIsland
}
