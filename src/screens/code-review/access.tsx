/**
 * Who may use Lyzard, for admins: people on the waitlist first, then the ones
 * already approved or blocked. Each decision is a form post, like every other
 * code review action.
 */

import { useEffect, useState } from "react"
import { OrbitIcon } from "@/components/orbit-icon"
import { DirectorySearch, NoMatches } from "@/screens/code-review/directory"
import { CrNotice, GitHubAccount, LoadError, SignInPanel, SkeletonAccount, SkeletonRows } from "@/components/code-review/ui"
import { ApiError } from "@/lib/api-answer"
import { codeReviewData, loadNotice } from "@/lib/code-review-client"
import { avatarUrl, formatDate } from "@/lib/code-review-format"
import type { Notice } from "@/lib/code-review-paths"
import type { AccessPerson } from "@/lib/code-review-types"
import { useI18n } from "@/lib/i18n"
import { useRouter } from "@/lib/navigation"
import { useLoad } from "@/screens/code-review/use-load"

export type CodeReviewAccessProps = {
  signedIn: boolean
  notice: Notice | null
  path: string
}

function Decision({ person, status, csrf }: { person: AccessPerson; status: "approved" | "blocked"; csrf: string }) {
  const { t } = useI18n()
  const label =
    status === "approved" ? t("cr.access.approve") : person.status === "pending" ? t("cr.access.reject") : t("cr.access.revoke")
  return (
    <form method="post" action={`/code-review/access/${person.user.id}`}>
      <input type="hidden" name="_csrf" value={csrf} />
      <input type="hidden" name="status" value={status} />
      <button
        className={`${status === "approved" ? "btn-primary" : "btn-ghost"} btn-sm btn-inline`}
        type="submit"
        aria-label={`${label}: ${person.user.login}`}
      >
        {label}
      </button>
    </form>
  )
}

function People({ title, empty, people, csrf }: { title: string; empty?: string; people: AccessPerson[]; csrf: string | null }) {
  const { t, lang } = useI18n()
  if (people.length === 0 && !empty) return null
  return (
    <section className="cw-group">
      <h2 className="t-h2"><OrbitIcon name="user" />{title} <span className="cw-count">{people.length}</span></h2>
      {people.length === 0 ? (
        <p className="t-small">{empty}</p>
      ) : (
        <ul className="cr-rows">
          {people.map((person) => {
            const avatar = avatarUrl(person.user.avatarUrl)
            return (
              <li key={person.user.id}>
                <div>
                  <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {avatar && <img src={avatar} alt="" width={24} height={24} />}
                    <a className="name" href={`https://github.com/${encodeURIComponent(person.user.login)}`} rel="noopener noreferrer">
                      {person.user.login}
                    </a>
                  </span>
                  <div className="meta">
                    {person.user.name && `${person.user.name} · `}
                    {person.decidedAt
                      ? person.decidedBy
                        ? t("cr.access.decided", { date: formatDate(person.decidedAt, lang), login: person.decidedBy })
                        : formatDate(person.decidedAt, lang)
                      : t("cr.access.requested", { date: formatDate(person.requestedAt, lang) })}
                    {person.installations.length > 0 && ` · ${t("cr.access.installedOn", { accounts: person.installations.join(", ") })}`}
                  </div>
                </div>
                {csrf && (
                  <div className="actions">
                    {person.status !== "approved" && <Decision person={person} status="approved" csrf={csrf} />}
                    {person.status !== "blocked" && <Decision person={person} status="blocked" csrf={csrf} />}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function CodeReviewAccess({ signedIn, notice, path }: CodeReviewAccessProps) {
  const { t } = useI18n()
  const { state, reload } = useLoad(async (signal) => {
    const [me, people] = await Promise.all([codeReviewData.me(signal), codeReviewData.people(signal)])
    return { ...me, people }
  }, signedIn)
  const failure = state.status === "error" && state.error instanceof ApiError ? state.error : null
  const ended = !!failure?.unauthorized
  const refused = failure?.status === 403

  const router = useRouter()
  useEffect(() => {
    // Not an admin: nothing to see here.
    if (refused) router.replace("/code-review")
  }, [refused, router])

  const ready = signedIn && state.status === "ready" ? state.data : null
  const loading = signedIn && (state.status === "loading" || refused)
  const shownNotice = ended ? "session-ended" : state.status === "error" ? (loadNotice(state.error) ?? notice) : notice
  const [query, setQuery] = useState("")
  const people = (ready?.people ?? []).filter(({ user, installations }) =>
    [user.name, user.login, ...installations].some((field) => field?.toLowerCase().includes(query.trim().toLowerCase())),
  )
  const group = (status: AccessPerson["status"]) => people.filter((person) => person.status === status)

  return (
    <>
      <header className="cr-head">
        <div>
          <nav className="cr-crumbs" aria-label={t("cr.kicker")}>
            <a href="/code-review">{t("cr.repositories")}</a>
            <span aria-hidden="true">/</span>
            <span>{t("cr.access.title")}</span>
          </nav>
          <h1 className="t-hero">{t("cr.access.title")}</h1>
          <p className="t-intro">{t("cr.access.intro")}</p>
        </div>
        {ready ? <GitHubAccount user={ready.user} csrf={ready.csrf} /> : loading && <SkeletonAccount />}
      </header>

      <CrNotice notice={shownNotice} closeHref={path} />

      {(!signedIn || ended) && <SignInPanel returnTo={path} />}
      {loading && <SkeletonRows rows={4} />}
      {failure && !ended && !refused && <LoadError onRetry={reload} />}

      {ready && (
        <>
          {!ready.csrf && <p className="t-small">{t("cr.notConfigured")}</p>}
          <DirectorySearch label={t("cr.directory.person")} query={query} onChange={setQuery} count={people.length} />
          {!!query.trim() && !people.length && <NoMatches reset={() => setQuery("")} />}
          <People title={t("cr.access.waiting")} empty={query.trim() ? undefined : t("cr.access.nobodyWaiting")} people={group("pending")} csrf={ready.csrf} />
          <People title={t("cr.access.approved")} people={group("approved")} csrf={ready.csrf} />
          <People title={t("cr.access.blocked")} people={group("blocked")} csrf={ready.csrf} />
        </>
      )}
    </>
  )
}
