/** The code review home screen inside the application frame; its data loads from the browser. */

import { AppShell } from "@/components/app-shell"
import { Providers, type AppPageProps } from "@/islands/providers"
import { CodeReviewHome, type CodeReviewHomeProps } from "@/screens/code-review/home"

export default function CodeReviewHomeIsland({ address, lang, pathname, search, ...screen }: AppPageProps & CodeReviewHomeProps) {
  return (
    <Providers lang={lang} pathname={pathname} search={search}>
      <AppShell address={address}>
        <div className="page">
          <CodeReviewHome {...screen} />
        </div>
      </AppShell>
    </Providers>
  )
}
