/** The disputes screen inside the application frame. */

import { AppShell } from "@/components/app-shell"
import { Providers, type AppPageProps } from "@/islands/providers"
import Disputes from "@/screens/payments/disputes"

export default function DisputesIsland({ address, signedIn, ...page }: AppPageProps & { signedIn: boolean }) {
  return (
    <Providers {...page}>
      <AppShell address={address}>
        <Disputes signedIn={signedIn} path={page.pathname} />
      </AppShell>
    </Providers>
  )
}
