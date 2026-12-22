/** A screen that runs agents, closed to this person, inside the application frame. */

import { AccessClosed } from "@/components/access-closed"
import { AppShell } from "@/components/app-shell"
import { Providers, type AppPageProps } from "@/islands/providers"
import type { ClosedReason } from "@/lib/access-gate"

export default function AccessClosedIsland({ address, reason, ...page }: AppPageProps & { reason: ClosedReason }) {
  return (
    <Providers {...page}>
      <AppShell address={address}>
        <div className="page">
          <AccessClosed reason={reason} returnTo={`${page.pathname}${page.search}`} />
        </div>
      </AppShell>
    </Providers>
  )
}
