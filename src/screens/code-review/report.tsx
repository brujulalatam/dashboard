/**
 * A project report: findings by severity and the scale strip, or the
 * progress of one still being written, and whether the report matches its
 * record on Stellar. People with write access send findings to be fixed, one
 * by one or all at once.
 *
 * The account, the report and the write access load in parallel from the
 * browser. While the report is being written or a fix runs, only the report
 * is asked for again, every few seconds while the tab is visible: each
 * finding shows "fixed" as soon as its fix is in, and each fix how far it is.
 */

import { useEffect, useState } from "react"
import {
  CrNotice,
  GitHubAccount,
  Html,
  LoadError,
  ProgressBar,
  ScaleStrip,
  SignInPanel,
  Skeleton,
  SkeletonAccount,
  SkeletonRows,
} from "@/components/code-review/ui"
import { CodeReviewLoadError, codeReviewData, loadNotice } from "@/lib/code-review-client"
import {
  anchorContractUrl,
  anchorTxUrl,
  categoryKey,
  compact,
  findingUrl,
  formatDate,
  githubLink,
  groupBySeverity,
  severityCounts,
  shortId,
  stepKey,
  usd,
} from "@/lib/code-review-format"
import {
  coveredFindings,
  findingFixStates,
  fixProgress,
  isActiveFix,
  isBlockNote,
  noteDiff,
  type NumberedOption,
  outcomeCounts,
  preparedDiff,
  reportFixProgress,
} from "@/lib/code-review-fixes"
import { inlineMarkdown, markdown } from "@/lib/code-review-markdown"
import { repoPath, withNotice, type Notice } from "@/lib/code-review-paths"
import type { FixOption, FixOutcomeStatus, PreparedChange, ProjectReport, ReportFix, ReportResponse, WebUser } from "@/lib/code-review-types"
import { useI18n } from "@/lib/i18n"
import { useRouter } from "@/lib/navigation"
import { useLoad } from "@/screens/code-review/use-load"

/** Between reads while the report is queued or running (Lyzard's pace). */
export const REPORT_POLL_MS = 6_000
/** Between reads while a fix runs. */
export const FIX_POLL_MS = 5_000
const OUTCOME_ORDER: FixOutcomeStatus[] = ["fixed", "human", "not-a-problem", "failed"]

export type CodeReviewReportProps = {
  owner: string
  repo: string
  id: string
  signedIn: boolean
  notice: Notice | null
  path: string
}

type Loaded = { user: WebUser; csrf: string | null; data: ReportResponse; canWrite: boolean }

/** Copies a diff; says so only once the browser took it. */
function CopyDiffButton({ diff }: { diff: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(diff)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // The browser refused the write; the diff stays selectable in the code block.
    }
  }
  return (
    <button className="btn-ghost btn-sm btn-inline" type="button" onClick={copy}>
      {copied ? t("cr.fix.copied") : t("cr.fix.copyDiff")}
    </button>
  )
}

/** A note with paragraphs or a diff to apply by hand, and a button that copies the diff. */
function FixNote({ note }: { note: string }) {
  const diff = noteDiff(note)
  return (
    <div className="cr-fix-note">
      <Html className="cr-md" html={markdown(note)} />
      {diff && <CopyDiffButton diff={diff} />}
    </div>
  )
}

/**
 * Where a pick for one finding is posted: the fixes route, with the finding, the fix whose outcome
 * the page shows (`fromFix`) and what was picked.
 */
type PickForm = { action: string; csrf: string; findingId: string; fromFix: string }

/**
 * Up to three ways to resolve a finding left to a person. With write access each one is a control:
 * picking it asks Lyzard to fix the finding that way. Otherwise they are listed to read.
 */
function FixOptions({ options, form }: { options: NumberedOption[]; form: PickForm | null }) {
  const { t } = useI18n()
  const body = (option: FixOption) => (
    <span className="text">
      <Html as="span" className="title" html={inlineMarkdown(option.title)} />
      {option.detail && <Html as="span" className="detail" html={inlineMarkdown(option.detail)} />}
    </span>
  )
  return (
    <div className="cr-fix-options">
      <p className="head">{t("cr.fix.options.title")}</p>
      <ol>
        {options.map((option, index) => (
          <li key={index}>
            {form ? (
              <form method="post" action={form.action}>
                <input type="hidden" name="_csrf" value={form.csrf} />
                <input type="hidden" name="findingId" value={form.findingId} />
                <input type="hidden" name="fromFix" value={form.fromFix} />
                <input type="hidden" name="option" value={option.number} />
                <button className="cr-option" type="submit" aria-label={t("cr.fix.options.pick", { number: option.number })}>
                  <span className="box" aria-hidden="true" />
                  {body(option)}
                </button>
              </form>
            ) : (
              <div className="cr-option is-static">
                <span className="number" aria-hidden="true">
                  {option.number}
                </span>
                {body(option)}
              </div>
            )}
          </li>
        ))}
      </ol>
      {form && <p className="hint">{t("cr.fix.options.hint")}</p>}
    </div>
  )
}

/**
 * A change to files CI runs that Lyzard wrote but did not commit: the diff as it is (never through
 * Markdown), a button that copies it and, with write access, one that commits exactly these edits.
 * A diff quoting something the page would redact is not shown at all.
 */
function PreparedChangeBlock({ change, form }: { change: PreparedChange; form: PickForm | null }) {
  const { t } = useI18n()
  const diff = preparedDiff(change)
  if (!diff) return null
  return (
    <div className="cr-fix-note cr-change">
      <p className="head">{t("cr.fix.change.title")}</p>
      <p className="hint">{t("cr.fix.change.hint")}</p>
      <div className="cr-md">
        <pre>
          <code>{diff}</code>
        </pre>
      </div>
      <div className="actions">
        <CopyDiffButton diff={diff} />
        {form && (
          <form method="post" action={form.action}>
            <input type="hidden" name="_csrf" value={form.csrf} />
            <input type="hidden" name="findingId" value={form.findingId} />
            <input type="hidden" name="fromFix" value={form.fromFix} />
            <input type="hidden" name="apply" value="1" />
            <button className="btn-primary btn-sm btn-inline" type="submit">
              {t("cr.fix.change.apply")}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

export function CodeReviewReport({ owner, repo, id, signedIn, notice, path }: CodeReviewReportProps) {
  const { t, lang } = useI18n()
  const base = repoPath(owner, repo)
  const { state, reload, setState } = useLoad<Loaded>(async (signal) => {
    const [me, data, repos] = await Promise.all([
      codeReviewData.me(signal),
      codeReviewData.report(owner, repo, id, signal),
      // "Try again" and the fix buttons need write access; without the list the report still shows.
      codeReviewData.repos(signal).catch(() => null),
    ])
    const canWrite = !!repos?.repos.some(
      (item) => item.owner.toLowerCase() === owner.toLowerCase() && item.name.toLowerCase() === repo.toLowerCase() && item.canWrite,
    )
    return { ...me, data, canWrite }
  }, signedIn)
  const [refreshing, setRefreshing] = useState(false)

  const failure = state.status === "error" && state.error instanceof CodeReviewLoadError ? state.error : null
  const ended = !!failure?.unauthorized
  const forbidden = failure?.status === 403
  const notApproved = !!failure?.notApproved
  const missing = failure?.status === 404

  const router = useRouter()
  useEffect(() => {
    if (forbidden) router.replace(notApproved ? "/code-review" : withNotice("/code-review", "not-found"))
  }, [forbidden, notApproved, router])

  const ready = signedIn && state.status === "ready" ? state.data : null
  const report: ProjectReport | null = ready?.data.report ?? null
  const fixes: ReportFix[] = ready?.data.fixes ?? []
  const inProgress = report?.status === "queued" || report?.status === "running"
  const fixing = fixes.some(isActiveFix)
  const every = inProgress ? REPORT_POLL_MS : fixing ? FIX_POLL_MS : null

  async function readReport(signal?: AbortSignal) {
    try {
      const data = await codeReviewData.report(owner, repo, id, signal)
      setState((previous) => (previous.status === "ready" ? { status: "ready", data: { ...previous.data, data } } : previous))
    } catch (error) {
      // A dead session, or a report this person can no longer open: stop and show it.
      if (error instanceof CodeReviewLoadError && (error.unauthorized || error.notFound || error.status === 403)) setState({ status: "error", error })
      // Anything else: keep what is on screen and try again on the next read.
    }
  }

  useEffect(() => {
    if (!every) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      if (document.visibilityState !== "hidden") await readReport(controller.signal)
      if (!controller.signal.aborted) timer = setTimeout(tick, every)
    }
    timer = setTimeout(tick, every)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restarts only when the pace changes
  }, [every, owner, repo, id])

  async function refreshNow() {
    setRefreshing(true)
    await readReport()
    setRefreshing(false)
  }

  const shownNotice = ended ? "session-ended" : state.status === "error" ? (loadNotice(state.error) ?? notice) : notice
  const loading = signedIn && !ended && (state.status === "loading" || forbidden)
  const csrf = ready?.csrf ?? null
  const failed = !!report && !inProgress && (report.status === "failed" || !report.result)
  const result = report && !inProgress && !failed ? report.result : null
  const anchor = ready?.data.anchor ?? null
  const repoRef = { htmlUrl: `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}` }
  const fixStates = findingFixStates(fixes)
  const covered = coveredFindings(fixes)
  const canFix = !!ready?.canWrite && !!csrf && !!result
  const openFindings = result ? result.findings.filter((finding) => !covered.has(finding.id)).length : 0
  const fixAction = `${base}/reports/${encodeURIComponent(id)}/fixes`
  const findingTitles = new Map((report?.result?.findings ?? []).map((finding) => [finding.id, finding.title]))
  const overall = result ? reportFixProgress(result.findings.map((finding) => finding.id), fixStates) : null
  const findingsLabel = (count: number) => (count === 1 ? t("cr.findings.one") : t("cr.findings.other", { count }))
  const txUrl = report?.anchor ? anchorTxUrl(report.anchor) : null
  const contractUrl = report?.anchor ? anchorContractUrl(report.anchor) : null

  const meta = report
    ? report.sha
      ? t("cr.reportMetaSha", { branch: report.branch, sha: report.sha.slice(0, 7), date: formatDate(report.createdAt, lang), login: report.requestedBy })
      : t("cr.reportMeta", { branch: report.branch, date: formatDate(report.createdAt, lang), login: report.requestedBy })
    : ""

  function progressText(current: ProjectReport): string {
    const progress = current.progress
    if (!progress || current.status === "queued") return t("cr.status.queued")
    if (progress.step === "part") return t("cr.progress.part", { part: progress.part, parts: progress.parts })
    const key = stepKey(progress.step)
    return key ? t(key) : t("cr.status.running")
  }

  function fixStatusText(fix: ReportFix): string {
    if (fix.status === "queued") return t("cr.status.queued")
    if (fix.status === "running") {
      const progress = fixProgress(fix)
      if (progress.total > 0 && progress.done >= progress.total) return t("cr.fixes.opening")
      return fix.progress && fix.progress.parts > 1 ? t("cr.fixes.progress", fix.progress) : t("cr.fix.fixing")
    }
    if (fix.status === "failed") return t("cr.fix.error")
    const counts = outcomeCounts(fix)
    return OUTCOME_ORDER.filter((status) => counts[status] > 0)
      .map((status) => `${t(`cr.fix.outcome.${status}`)}: ${counts[status]}`)
      .join(" · ")
  }

  return (
    <>
      <header className="cr-head">
        <div>
          <nav className="cr-crumbs" aria-label={t("cr.kicker")}>
            <a href="/code-review">{t("cr.repositories")}</a>
            <span aria-hidden="true">/</span>
            <a href={base}>
              {owner}/{repo}
            </a>
          </nav>
          <h1 className="t-hero">{t("cr.reportTitle")}</h1>
          {meta && <p className="t-small">{meta}</p>}
          {loading && <Skeleton width="56%" height={12} className="is-line" />}
        </div>
        {ready ? <GitHubAccount user={ready.user} csrf={csrf} /> : loading && <SkeletonAccount />}
      </header>

      <CrNotice notice={shownNotice} closeHref={path} />

      {(!signedIn || ended) && <SignInPanel returnTo={path} />}
      {signedIn && state.status === "error" && !ended && !forbidden && !missing && <LoadError onRetry={reload} />}

      {loading && (
        <section aria-busy="true">
          <ScaleStrip severities={[]} pending={8} />
          <div className="cr-sk-block">
            <Skeleton width="34%" height={18} />
            <Skeleton width="92%" />
            <Skeleton width="86%" />
            <Skeleton width="64%" />
          </div>
          <h2 className="t-h2">{t("cr.findingsTitle")}</h2>
          <SkeletonRows rows={3} />
        </section>
      )}

      {missing && (
        <div className="state">
          <p className="state-title">{t("notFound.title")}</p>
          <div className="state-actions">
            <a className="btn-ghost btn-sm btn-inline" href={base}>
              {t("cr.backToRepository")}
            </a>
          </div>
        </div>
      )}

      {report && inProgress && (
        <section>
          <ScaleStrip severities={[]} pending={8} />
          <p className="cr-risk" role="status">
            {progressText(report)}
          </p>
          <p className="t-small">
            <span className="cr-live">{t("cr.live")}</span>{" "}
            <button className="cr-link" type="button" onClick={refreshNow} disabled={refreshing}>
              {t("cr.refresh")}
            </button>
          </p>
        </section>
      )}

      {report && failed && (
        <section>
          <div className="state state-error" role="alert">
            <p className="state-title">{t("cr.failed")}</p>
            {report.error && <div className="state-detail">{report.error}</div>}
            {ready?.canWrite && csrf && (
              <div className="state-actions">
                <form method="post" action={`${base}/projects`}>
                  <input type="hidden" name="_csrf" value={csrf} />
                  <input type="hidden" name="branch" value={report.branch} />
                  <button className="btn-primary btn-sm btn-inline" type="submit">
                    {t("cr.tryAgain")}
                  </button>
                </form>
              </div>
            )}
          </div>
          <p className="t-small" style={{ marginTop: 16 }}>
            <a className="cr-link" href={base}>
              ← {t("cr.backToRepository")}
            </a>
          </p>
        </section>
      )}

      {report && result && (
        <article>
          <ScaleStrip severities={result.findings.map((finding) => finding.severity)} />
          {severityCounts(result.findings).length > 0 && (
            <div className="cr-legend" aria-label={t("cr.scaleLabel")}>
              {severityCounts(result.findings).map((entry) => (
                <span key={entry.severity}>
                  <i className={`cr-mark sev-${entry.severity}`} aria-hidden="true" />
                  {entry.count} {t(`cr.severity.${entry.severity}`).toLowerCase()}
                </span>
              ))}
            </div>
          )}
          <p className="cr-risk">
            {t(`cr.risk.${result.risk}`)}, {findingsLabel(result.findings.length)}
          </p>
          <Html className="cr-md" html={markdown(result.summary)} />

          {result.recommendations.length > 0 && (
            <section className="cr-section">
              <h2 className="t-h2">{t("cr.recommendations")}</h2>
              <ol className="cr-recs">
                {result.recommendations.map((item, index) => (
                  <Html key={index} as="li" html={inlineMarkdown(item)} />
                ))}
              </ol>
            </section>
          )}

          {fixes.length > 0 && (
            <section className="cr-section" id="fixes">
              <h2 className="t-h2">
                {t("cr.fixes.title")} {fixing && <span className="cr-live">{t("cr.live")}</span>}
              </h2>
              <ul className="cr-rows">
                {fixes.map((fix) => {
                  const pullUrl = fix.pull ? githubLink(fix.pull.url) : null
                  const single = fix.scope === "finding" ? findingTitles.get(fix.findingIds[0] ?? "") : undefined
                  const progress = fixProgress(fix)
                  const active = isActiveFix(fix)
                  return (
                    <li key={fix.id}>
                      <div style={{ flex: 1 }}>
                        {single !== undefined ? (
                          <Html as="span" className="name" html={inlineMarkdown(single)} />
                        ) : (
                          <span className="name">{t("cr.fixes.all", { count: fix.findingIds.length })}</span>
                        )}
                        <div className="meta">
                          {fixStatusText(fix)}
                          {" · "}
                          {t("cr.fixes.meta", { login: fix.requestedBy, date: formatDate(fix.createdAt, lang) })}
                          {fix.usage && typeof fix.usage.costUsd === "number" && <>, {t("cr.fixes.cost", { cost: usd(fix.usage.costUsd) })}</>}
                        </div>
                        {active && (
                          <>
                            <ProgressBar percent={progress.percent} label={t("cr.fixes.title")} />
                            <div className="meta">
                              {t("cr.fixes.percent", { done: progress.done, total: progress.total, fixed: progress.fixed })} · {progress.percent}%
                            </div>
                          </>
                        )}
                        {fix.status === "failed" && fix.error && <div className="meta">{fix.error}</div>}
                        {fix.status === "done" && !fix.pull && <div className="meta">{t("cr.fixes.noPull")}</div>}
                      </div>
                      {fix.pull && (
                        <div className="actions">
                          {pullUrl ? (
                            <a className="cr-link" href={pullUrl} rel="noopener noreferrer">
                              {t("cr.fixes.pull", { number: fix.pull.number })} ↗
                            </a>
                          ) : (
                            <span className="cr-link">{t("cr.fixes.pull", { number: fix.pull.number })}</span>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          <section className="cr-section">
            <h2 className="t-h2">{t("cr.findingsTitle")}</h2>
            {overall && fixes.length > 0 && overall.total > 0 && (
              <div className="cr-fix-summary">
                <p>
                  <strong>{t("cr.fixes.reportProgress", { fixed: overall.fixed, total: overall.total })}</strong> · {overall.percent}%
                  {overall.fixing > 0 && <> · {t("cr.fixes.reportFixing", { count: overall.fixing })}</>}
                </p>
                <ProgressBar percent={overall.percent} label={t("cr.fixes.reportProgress", { fixed: overall.fixed, total: overall.total })} />
              </div>
            )}
            {canFix && openFindings > 0 && (
              <div className="cr-fix-all">
                <p>{t("cr.fix.allHint")}</p>
                <form method="post" action={fixAction}>
                  <input type="hidden" name="_csrf" value={csrf ?? ""} />
                  <button className="btn-primary btn-sm btn-inline" type="submit">
                    {t("cr.fix.all", { count: openFindings })}
                  </button>
                </form>
              </div>
            )}
            {result.findings.length === 0 ? (
              <p className="t-small">{t("cr.noFindings")}</p>
            ) : (
              groupBySeverity(result.findings).map((group) => (
                <div className="cr-group" key={group.severity}>
                  <h3>
                    <i className={`cr-mark sev-${group.severity}`} aria-hidden="true" />
                    {t(`cr.severity.${group.severity}`)} ({group.findings.length})
                  </h3>
                  {group.findings.map((finding) => {
                    const fixState = fixStates.get(finding.id)
                    const pull = fixState?.kind === "fixed" ? fixState.pull : null
                    const pullUrl = pull ? githubLink(pull.url) : null
                    const note = fixState?.kind === "fixed" || fixState?.kind === "outcome" ? fixState.note : ""
                    const sendable = canFix && !covered.has(finding.id)
                    const pickForm =
                      sendable && csrf && fixState?.kind === "outcome" ? { action: fixAction, csrf, findingId: finding.id, fromFix: fixState.fixId } : null
                    const options = fixState?.kind === "outcome" ? fixState.options : []
                    const change = fixState?.kind === "outcome" ? fixState.change : null
                    const category = categoryKey(finding.category)
                    return (
                      <div className="cr-finding" id={`finding-${finding.id}`} key={finding.id}>
                        <h4>
                          <span className={`cr-mark sev-${finding.severity}`} title={t(`cr.severity.${finding.severity}`)} />
                          <Html as="span" html={inlineMarkdown(finding.title)} />
                        </h4>
                        <p className="where">
                          <a href={findingUrl(repoRef, report, finding)} rel="noopener noreferrer">
                            {finding.path}
                          </a>
                          ,{" "}
                          {finding.endLine > finding.startLine
                            ? t("cr.lines", { start: finding.startLine, end: finding.endLine })
                            : t("cr.line", { start: finding.startLine })}
                          , {category ? t(category) : finding.category}
                        </p>
                        <Html className="cr-md" html={markdown(finding.explanation)} />
                        {finding.recommendation && (
                          <div className="advice">
                            <p>
                              <strong>{t("cr.recommendation")}.</strong> <Html as="span" html={inlineMarkdown(finding.recommendation)} />
                            </p>
                          </div>
                        )}
                        {(fixState || sendable) && (
                          <div className="fix">
                            <div className="fix-state">
                              {fixState?.kind === "fixing" && <span className="tag cr-live">{t("cr.fix.fixing")}</span>}
                              {fixState?.kind === "fixing" && fixState.choice?.kind === "option" && (
                                <span className="note">
                                  {t("cr.fix.applyingOption", { number: fixState.choice.number })}{" "}
                                  <Html as="span" html={inlineMarkdown(fixState.choice.title)} />
                                </span>
                              )}
                              {fixState?.kind === "fixing" && fixState.choice?.kind === "apply" && <span className="note">{t("cr.fix.applyingChange")}</span>}
                              {fixState?.kind === "fixed" &&
                                (pull ? (
                                  pullUrl ? (
                                    <a className="cr-link" href={pullUrl} rel="noopener noreferrer">
                                      {t("cr.fix.fixedIn", { number: pull.number })} ↗
                                    </a>
                                  ) : (
                                    <span className="tag">{t("cr.fix.fixedIn", { number: pull.number })}</span>
                                  )
                                ) : (
                                  <span className="tag">{t("cr.fix.fixedPending")}</span>
                                ))}
                              {fixState?.kind === "outcome" && <span className="tag">{t(`cr.fix.outcome.${fixState.status}`)}</span>}
                              {fixState?.kind === "error" && <span className="tag">{t("cr.fix.error")}</span>}
                              {note && !isBlockNote(note) && <Html as="span" className="note" html={inlineMarkdown(note)} />}
                              {fixState?.kind === "error" && fixState.error && <span className="note">{fixState.error}</span>}
                            </div>
                            {sendable && (
                              <form method="post" action={fixAction}>
                                <input type="hidden" name="_csrf" value={csrf ?? ""} />
                                <input type="hidden" name="findingId" value={finding.id} />
                                <button className="btn-ghost btn-sm btn-inline" type="submit">
                                  {fixState ? t("cr.tryAgain") : t("cr.fix.one")}
                                </button>
                              </form>
                            )}
                          </div>
                        )}
                        {note && isBlockNote(note) && <FixNote note={note} />}
                        {options.length > 0 && <FixOptions options={options} form={pickForm} />}
                        {change && <PreparedChangeBlock change={change} form={pickForm} />}
                      </div>
                    )
                  })}
                </div>
              ))
            )}
          </section>

          <section className="cr-section">
            <h2 className="t-h2">{t("cr.architecture")}</h2>
            <Html className="cr-md" html={markdown(result.architecture)} />
          </section>

          {result.strengths.length > 0 && (
            <section className="cr-section">
              <h2 className="t-h2">{t("cr.strengths")}</h2>
              <ul className="cr-md" style={{ paddingLeft: 20, listStyle: "square" }}>
                {result.strengths.map((item, index) => (
                  <Html key={index} as="li" html={inlineMarkdown(item)} />
                ))}
              </ul>
            </section>
          )}

          <footer className="cr-facts">
            {report.coverage && (
              <p>
                {t("cr.coverage", {
                  read: report.coverage.filesRead,
                  total: report.coverage.filesTotal,
                  chars: compact(report.coverage.charsRead, lang),
                  charsTotal: compact(report.coverage.charsTotal, lang),
                })}
              </p>
            )}
            {report.usage && typeof report.usage.costUsd === "number" && <p>{t("cr.cost", { cost: usd(report.usage.costUsd) })}</p>}
            {anchor === "verified" && report.anchor && (
              <p>
                {t("cr.anchor.verified", { network: report.anchor.network, seq: report.anchor.seq })}
                {txUrl && (
                  <>
                    {" "}
                    <a href={txUrl} rel="noopener noreferrer">
                      {t("cr.anchor.transaction")}
                      {report.anchor.txHash ? ` ${shortId(report.anchor.txHash, 6, 6)}` : ""} ↗
                    </a>
                  </>
                )}
                {contractUrl && (
                  <>
                    {" · "}
                    <a href={contractUrl} rel="noopener noreferrer">
                      {t("cr.anchor.contract")}
                      {report.anchor.contractId ? ` ${shortId(report.anchor.contractId)}` : ""} ↗
                    </a>
                  </>
                )}
              </p>
            )}
            {anchor === "mismatch" && <p className="mismatch">{t("cr.anchor.mismatch")}</p>}
            {anchor === "unrecorded" && <p>{t("cr.anchor.unrecorded")}</p>}
            {anchor === null && report.anchor && <p>{t("cr.anchor.unknown")}</p>}
          </footer>
        </article>
      )}
    </>
  )
}
