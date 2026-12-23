/** The code review home screen inside the application frame; its data loads from the browser. */

import { AppShell } from "@/components/app-shell"
import { Providers, type AppPageProps } from "@/islands/providers"
import { CodeReviewHome, type CodeReviewHomeProps } from "@/screens/code-review/home"

export default function CodeReviewHomeIsland({ address, lang, theme, pathname, search, ...screen }: AppPageProps & CodeReviewHomeProps) {
  return (
    <Providers lang={lang} theme={theme} pathname={pathname} search={search}>
      <AppShell address={address}>
        <div className="page review-page review-workspace">
          <CodeReviewHome {...screen} />
        </div>
      </AppShell>
    </Providers>
  )
}
