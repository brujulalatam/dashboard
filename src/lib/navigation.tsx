/**
 * The little of Next's router the screens use, for an app with real pages.
 *
 * Every screen is a full page now (Astro renders it on the server and React
 * hydrates it), so moving between screens is an ordinary navigation: `push`
 * and `replace` change `window.location`, and there is no client cache to
 * refresh. The current path and query come from the server through
 * `NavigationProvider`, so the first render on the server and the one in the
 * browser agree and hydration has nothing to correct.
 */

import { createContext, useContext, useMemo, type ReactNode } from "react"

type Location = { pathname: string; search: string }

const NavigationContext = createContext<Location | null>(null)

export function NavigationProvider({
  pathname,
  search,
  children,
}: Location & { children: ReactNode }) {
  const value = useMemo(() => ({ pathname, search }), [pathname, search])
  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>
}

export type Router = {
  push: (href: string) => void
  replace: (href: string) => void
  back: () => void
  refresh: () => void
}

/** One object for the whole app, so it is safe in effect dependencies. */
const router: Router = {
  push: (href) => window.location.assign(href),
  replace: (href) => window.location.replace(href),
  back: () => window.history.back(),
  refresh: () => window.location.reload(),
}

export function useRouter(): Router {
  return router
}

function currentLocation(context: Location | null): Location {
  if (context) return context
  if (typeof window !== "undefined") {
    return { pathname: window.location.pathname, search: window.location.search }
  }
  return { pathname: "/", search: "" }
}

export function usePathname(): string {
  return currentLocation(useContext(NavigationContext)).pathname
}

export function useSearchParams(): URLSearchParams {
  const { search } = currentLocation(useContext(NavigationContext))
  return useMemo(() => new URLSearchParams(search), [search])
}
