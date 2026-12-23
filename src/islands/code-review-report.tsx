/** The code review report screen inside the application frame; its data loads from the browser. */

import { AppShell } from "@/components/app-shell"
import { Providers, type AppPageProps } from "@/islands/providers"
import { CodeReviewReport, type CodeReviewReportProps } from "@/screens/code-review/report"

export default function CodeReviewReportIsland({ address, lang, theme, pathname, search, ...screen }: AppPageProps & CodeReviewReportProps) {
  return (
    <Providers lang={lang} theme={theme} pathname={pathname} search={search}>
      <AppShell address={address}>
        <div className="page project-report-page">
          <CodeReviewReport {...screen} />
        </div>
      </AppShell>
    </Providers>
  )
}
