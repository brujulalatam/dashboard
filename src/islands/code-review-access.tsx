/** The code review access screen inside the application frame; its data loads from the browser. */

import { AppShell } from "@/components/app-shell"
import { Providers, type AppPageProps } from "@/islands/providers"
import { CodeReviewAccess, type CodeReviewAccessProps } from "@/screens/code-review/access"

export default function CodeReviewAccessIsland({ address, lang, pathname, search, ...screen }: AppPageProps & CodeReviewAccessProps) {
  return (
    <Providers lang={lang} pathname={pathname} search={search}>
      <AppShell address={address}>
        <div className="page">
          <CodeReviewAccess {...screen} />
        </div>
      </AppShell>
    </Providers>
  )
}
