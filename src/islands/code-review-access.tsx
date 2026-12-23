/** The code review access screen inside the application frame; its data loads from the browser. */

import { AppShell } from "@/components/app-shell"
import { Providers, type AppPageProps } from "@/islands/providers"
import { CodeReviewAccess, type CodeReviewAccessProps } from "@/screens/code-review/access"

export default function CodeReviewAccessIsland({ address, lang, theme, pathname, search, ...screen }: AppPageProps & CodeReviewAccessProps) {
  return (
    <Providers lang={lang} theme={theme} pathname={pathname} search={search}>
      <AppShell address={address}>
        <div className="page review-page review-workspace">
          <CodeReviewAccess {...screen} />
        </div>
      </AppShell>
    </Providers>
  )
}
