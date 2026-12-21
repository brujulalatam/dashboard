/**
 * Code review: signed out of GitHub, what Lyzard does and the way in; signed
 * in, the repositories where Lyzard is installed and the person has access.
 * The account and the list load in parallel from the browser. Someone an admin
 * has not approved sees that they are on the waitlist instead of the list.
 */

import { CrNotice, GitHubAccount, LoadError, SignInPanel, SkeletonAccount, SkeletonRows } from "@/components/code-review/ui"
import { CodeReviewLoadError, codeReviewData, loadNotice } from "@/lib/code-review-client"
import { githubLink } from "@/lib/code-review-format"
import { repoPath, type Notice } from "@/lib/code-review-paths"
import { useI18n } from "@/lib/i18n"
import { useLoad } from "@/screens/code-review/use-load"

export type CodeReviewHomeProps = {
  /** Whether the GitHub session cookie is there; without it nothing is loaded. */
  signedIn: boolean
  notice: Notice | null
  path: string
}

export function CodeReviewHome({ signedIn, notice, path }: CodeReviewHomeProps) {
  const { t } = useI18n()
  const { state, reload } = useLoad(
    async (signal) => {
      const [me, data] = await Promise.all([
        codeReviewData.me(signal),
        codeReviewData.repos(signal).catch((error: unknown) => {
          if (error instanceof CodeReviewLoadError && error.notApproved) return null
          throw error
        }),
      ])
      return { ...me, data }
    },
    signedIn,
  )
  const ended = state.status === "error" && state.error instanceof CodeReviewLoadError && state.error.unauthorized
  const showSignIn = !signedIn || ended
  const shownNotice = ended ? "session-ended" : state.status === "error" ? (loadNotice(state.error) ?? notice) : notice
  const ready = signedIn && state.status === "ready" ? state.data : null
  const listing = signedIn && !ended
  const repos = ready?.data ?? null
  const waiting = !!ready && !repos
  const blocked = ready?.access.status === "blocked"
  const installUrl = repos ? githubLink(repos.installUrl) : null

  return (
    <>
      <header className="cr-head">
        <div>
          <div className="section-label">[ ] {t("cr.kicker")}</div>
          <h1 className="t-hero">{listing && !waiting ? t("cr.repositories") : t("cr.title")}</h1>
          <p className="t-intro">{listing && !waiting ? t("cr.repositoriesIntro") : t("cr.intro")}</p>
          {ready?.access.admin && (
            <a className="cr-link" href="/code-review/access">
              {ready.access.pending > 0 ? t("cr.access.linkPending", { count: ready.access.pending }) : t("cr.access.title")} →
            </a>
          )}
        </div>
        {listing && (ready ? <GitHubAccount user={ready.user} csrf={ready.csrf} /> : state.status === "loading" && <SkeletonAccount />)}
      </header>

      <CrNotice notice={shownNotice} closeHref={path} />

      {showSignIn && <SignInPanel returnTo={path} />}
      {listing && state.status === "loading" && <SkeletonRows rows={4} />}
      {listing && state.status === "error" && <LoadError onRetry={reload} />}

      {waiting && (
        <div className="state">
          <p className="state-title">{t(blocked ? "cr.waitlist.blockedTitle" : "cr.waitlist.title")}</p>
          <p className="state-hint">{t(blocked ? "cr.waitlist.blockedHint" : "cr.waitlist.hint")}</p>
          {!blocked && (
            <div className="state-actions">
              <button className="btn-ghost btn-sm btn-inline" type="button" onClick={reload}>
                {t("cr.waitlist.check")}
              </button>
            </div>
          )}
        </div>
      )}

      {repos &&
        (repos.repos.length === 0 ? (
          <div className="state">
            <p className="state-title">{t("cr.noRepositories")}</p>
            {installUrl && (
              <div className="state-actions">
                <a className="btn-primary btn-sm btn-inline" href={installUrl} rel="noopener noreferrer">
                  {t("cr.installApp")} ↗
                </a>
              </div>
            )}
          </div>
        ) : (
          <>
            <ul className="cr-rows">
              {repos.repos.map((repo) => (
                <li key={`${repo.owner}/${repo.name}`}>
                  <div>
                    <a className="name" href={repoPath(repo.owner, repo.name)}>
                      {repo.owner}/{repo.name}
                    </a>
                    <span className="tags">
                      {repo.private && <span className="tag">{t("cr.private")}</span>}
                      {repo.archived && <span className="tag">{t("cr.archived")}</span>}
                      {!repo.canWrite && <span className="tag">{t("cr.readOnly")}</span>}
                    </span>
                    {repo.description && <div className="meta">{repo.description}</div>}
                  </div>
                  <a className="cr-link" href={repoPath(repo.owner, repo.name)} aria-hidden="true" tabIndex={-1}>
                    →
                  </a>
                </li>
              ))}
            </ul>
            {installUrl && (
              <p className="t-small" style={{ marginTop: 16 }}>
                <a className="cr-link" href={installUrl} rel="noopener noreferrer">
                  {t("cr.manageInstallation")} ↗
                </a>
              </p>
            )}
          </>
        ))}
    </>
  )
}
