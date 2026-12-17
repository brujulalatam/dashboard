/**
 * The application frame around a server-rendered code review page.
 *
 * The page's content is Astro HTML passed in as children: React hydrates the
 * frame (language switch, wallet box, sign-out) and leaves the content alone.
 * A language change reloads, because only the server can re-render it.
 */

import type { ReactNode } from "react"
import { AppShell } from "@/components/app-shell"
import { Providers, type AppPageProps } from "@/islands/providers"

export default function CodeReviewShell({ address, children, ...page }: AppPageProps & { children?: ReactNode }) {
  return (
    <Providers {...page} reloadOnLangChange>
      <AppShell address={address}>{children}</AppShell>
    </Providers>
  )
}
