/** The code review repository screen inside the application frame; its data loads from the browser. */

import { AppShell } from "@/components/app-shell"
import { Providers, type AppPageProps } from "@/islands/providers"
import { CodeReviewRepository, type CodeReviewRepositoryProps } from "@/screens/code-review/repository"

export default function CodeReviewRepositoryIsland({ address, lang, pathname, search, ...screen }: AppPageProps & CodeReviewRepositoryProps) {
  return (
    <Providers lang={lang} pathname={pathname} search={search}>
      <AppShell address={address}>
        <div className="page">
          <CodeReviewRepository {...screen} />
        </div>
      </AppShell>
    </Providers>
  )
}
