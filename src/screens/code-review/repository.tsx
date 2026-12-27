/**
 * One repository: its open pull requests with Lyzard's status and a review
 * button, the project review form (a branch) and the project reports. The
 * account and the repository load in parallel from the browser.
 */

import { useEffect } from "react"
import { CrNotice, GitHubAccount, LoadError, SignInPanel, Skeleton, SkeletonAccount, SkeletonRows } from "@/components/code-review/ui"
import { ApiError } from "@/lib/api-answer"
import { codeReviewData, isNotApproved, isNotFound, loadNotice } from "@/lib/code-review-client"
import { compact, formatDate, githubLink, pullSummary } from "@/lib/code-review-format"
import { repoPath, withNotice, type Notice } from "@/lib/code-review-paths"
import { SEVERITIES, type ProjectReport, type Severity } from "@/lib/code-review-types"
import { useI18n } from "@/lib/i18n"
import { useRouter } from "@/lib/navigation"
import { OrbitIcon } from "@/components/orbit-icon"
import { useLoad } from "@/screens/code-review/use-load"

function Impact({ levels }: { levels: Severity[] }) {
  const { t } = useI18n()
  if (!levels.length) return null
  return (
    <div className="cw-impact" role="group" aria-label={t("cr.scaleLabel")}>
      {SEVERITIES.map((level) => {
        const count = levels.filter((value) => value === level).length
        return count ? <span key={level} data-level={level}>{t(`cr.severity.${level}`)} <b>{count}</b></span> : null
      })}
    </div>
  )
}

export type CodeReviewRepositoryProps = {
  owner: string
  repo: string
  signedIn: boolean
  notice: Notice | null
  path: string
}

export function CodeReviewRepository({ owner, repo, signedIn, notice, path }: CodeReviewRepositoryProps) {
  const { t, lang } = useI18n()
  const { state, reload } = useLoad(
    async (signal) => {
      const [me, data] = await Promise.all([codeReviewData.me(signal), codeReviewData.repository(owner, repo, signal)])
      return { ...me, data }
    },
    signedIn,
  )
  const failure = state.status === "error" && state.error instanceof ApiError ? state.error : null
  const ended = !!failure?.unauthorized
  const notFound = !!failure && isNotFound(failure)
  const notApproved = !!failure && isNotApproved(failure)

  const router = useRouter()
  useEffect(() => {
    // Not installed there, or not something this person can open: back to the list.
    // Someone on the waitlist goes there too, where it says so.
    if (notFound) router.replace(notApproved ? "/code-review" : withNotice("/code-review", "not-found"))
  }, [notFound, notApproved, router])

  const ready = signedIn && state.status === "ready" ? state.data : null
  const current = ready?.data.repo
  const title = current ? `${current.owner}/${current.name}` : `${owner}/${repo}`
  const base = current ? repoPath(current.owner, current.name) : repoPath(owner, repo)
  const repoUrl = current ? githubLink(current.htmlUrl) : null
  const canWrite = !!current?.canWrite
  const csrf = ready?.csrf ?? null
  const budget = ready && typeof ready.data.maxContextChars === "number" ? ready.data.maxContextChars : null
  const shownNotice = ended ? "session-ended" : state.status === "error" ? (loadNotice(state.error) ?? notice) : notice
  const loading = signedIn && !ended && (state.status === "loading" || notFound)

  function reportLine(report: ProjectReport): string {
    const findings = report.result?.findings.length ?? 0
    const date = formatDate(report.createdAt, lang)
    if (report.status !== "done" || !report.result) return date
    const summary = `${t(`cr.risk.${report.result.risk}`)}, ${findings === 1 ? t("cr.findings.one") : t("cr.findings.other", { count: findings })}`
    return `${date} · ${summary}`
  }

  return (
    <>
      <header className="cr-head">
        <div>
          <nav className="cr-crumbs" aria-label={t("cr.kicker")}>
            <a href="/code-review">{t("cr.repositories")}</a>
            <span aria-hidden="true">/</span>
            <span>{title}</span>
          </nav>
          <h1 className="t-hero" style={{ overflowWrap: "anywhere" }}>
            {title}
          </h1>
          {loading && <Skeleton width="48%" height={14} className="is-line" />}
          {current?.description && <p className="t-intro">{current.description}</p>}
          {repoUrl && (
            <a className="cr-link" href={repoUrl} rel="noopener noreferrer">
              {t("cr.openOnGitHub")} ↗
            </a>
          )}
        </div>
        {ready ? <GitHubAccount user={ready.user} csrf={csrf} /> : loading && <SkeletonAccount />}
      </header>

      <CrNotice notice={shownNotice} closeHref={path} />

      {(!signedIn || ended) && <SignInPanel returnTo={path} />}
      {signedIn && state.status === "error" && !ended && !notFound && <LoadError onRetry={reload} />}

      {loading && (
        <>
          <section className="cr-section">
            <h2 className="t-h2">{t("cr.projectReview")}</h2>
            <div className="cr-sk-block">
              <Skeleton width="72%" />
              <Skeleton width={260} height={34} />
            </div>
            <h3 className="t-h3" style={{ marginTop: 24 }}>
              {t("cr.pastReports")}
            </h3>
            <SkeletonRows rows={2} />
          </section>
          <section className="cr-section">
            <h2 className="t-h2">{t("cr.pullRequests")}</h2>
            <SkeletonRows rows={3} />
          </section>
        </>
      )}

      {ready && (
        <>
          <section className="cr-section cw-launch">
            <h2 className="t-h2"><OrbitIcon name="spark" />{t("cr.projectReview")}</h2>
            <p className="t-small" style={{ maxWidth: "68ch" }}>
              {budget !== null ? t("cr.projectIntro", { budget: compact(budget, lang) }) : t("cr.projectIntroNoBudget")}
            </p>
            {canWrite && csrf ? (
              <form className="cr-start" method="post" action={`${base}/projects`}>
                <input type="hidden" name="_csrf" value={csrf} />
                <label>
                  <span className="field-label">{t("cr.branch")}</span>
                  <select className="input" name="branch">
                    {ready.data.branches.map((branch) => (
                      <option key={branch} value={branch}>
                        {branch}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="btn-primary btn-inline" type="submit">
                  {t("cr.reviewProject")}
                </button>
              </form>
            ) : (
              <p className="t-small" style={{ color: "var(--text)" }}>
                {canWrite ? t("cr.notConfigured") : t("cr.needsWrite")}
              </p>
            )}

          </section>
          <section className="cr-section">
            <h2 className="t-h2"><OrbitIcon name="bars" />{t("cr.pastReports")} <span className="cw-count">{ready.data.reports.length}</span></h2>
            {ready.data.reports.length === 0 ? (
              <div className="state">
                <p className="state-title">{t("cr.noReports")}</p>
              </div>
            ) : (
              <ul className="cr-rows cw-history">
                {ready.data.reports.map((report) => (
                  <li key={report.id}>
                    <div>
                      <a className="name" href={`${base}/reports/${encodeURIComponent(report.id)}`}>
                        {report.branch}
                      </a>
                      {report.sha && <code className="cw-sha">{report.sha.slice(0, 7)}</code>}
                      <div className="meta">{reportLine(report)}</div>
                    </div>
                    <span className="cw-status" data-status={report.status}>{t(`cr.status.${report.status}`)}</span>
                    {report.status === "done" && (
                      <Impact levels={(report.result?.findings ?? []).map((finding) => finding.severity)} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="cr-section">
            <h2 className="t-h2"><OrbitIcon name="code" />{t("cr.pullRequests")} <span className="cw-count">{ready.data.pulls.length}</span></h2>
            {ready.data.pulls.length === 0 ? (
              <div className="state">
                <p className="state-title">{t("cr.noPullRequests")}</p>
              </div>
            ) : (
              <ul className="cr-rows">
                {ready.data.pulls.map((pull) => {
                  const status = pullSummary(pull.lyzard)
                  const pullUrl = githubLink(pull.htmlUrl)
                  return (
                    <li key={pull.number}>
                      <div>
                        {pullUrl ? (
                          <a className="name" href={pullUrl} rel="noopener noreferrer">
                            #{pull.number} {pull.title}
                          </a>
                        ) : (
                          <span className="name">
                            #{pull.number} {pull.title}
                          </span>
                        )}
                        <span className="tags">
                          {pull.draft && <span className="tag">{t("cr.draft")}</span>}
                          {status?.label && (
                            <span className="tag">
                              {t(status.label)}
                            </span>
                          )}
                          {status?.outdated && <span className="tag">{t("cr.pull.outdated")}</span>}
                        </span>
                        <div className="meta">
                          {t("cr.by", { login: pull.author })}, <span className="cr-path">{pull.headRef}</span>
                          {status && status.openFindings > 0 && (
                            <>
                              ,{" "}
                              {status.openFindings === 1
                                ? t("cr.pull.openFindings.one")
                                : t("cr.pull.openFindings.other", { count: status.openFindings })}
                            </>
                          )}
                          {status?.commentUrl && (
                            <>
                              {" · "}
                              <a className="cr-link" href={status.commentUrl} rel="noopener noreferrer">
                                {t("cr.pull.comment")} ↗
                              </a>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="actions">
                        {status && status.severities.length > 0 && <Impact levels={status.severities} />}
                        {canWrite && csrf && (
                          <form method="post" action={`${base}/pulls/${pull.number}/review`}>
                            <input type="hidden" name="_csrf" value={csrf} />
                            <button className="btn-ghost btn-sm btn-inline" type="submit">
                              {t("cr.reviewPull")}
                            </button>
                          </form>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  )
}
