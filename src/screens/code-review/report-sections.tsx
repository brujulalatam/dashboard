import { useState } from "react"
import { OrbitIcon } from "@/components/orbit-icon"
import { Html, ProgressBar } from "@/components/code-review/ui"
import { anchorContractUrl, anchorTxUrl, compact, formatDate, githubLink, shortId, usd } from "@/lib/code-review-format"
import { fixProgress, isActiveFix, outcomeCounts } from "@/lib/code-review-fixes"
import { inlineMarkdown, markdown } from "@/lib/code-review-markdown"
import type { AnchorCheck, FixOutcomeStatus, ProjectReport, ProjectResult, ReportFix } from "@/lib/code-review-types"
import { useI18n } from "@/lib/i18n"

const OUTCOME_ORDER: FixOutcomeStatus[] = ["fixed", "human", "not-a-problem", "failed"]
const runFilters = ["all", "pull", "human", "error"] as const
type RunFilter = (typeof runFilters)[number]
function matches(fix: ReportFix, filter: RunFilter) {
  switch (filter) {
    case "all":
      return true
    case "pull":
      return !!fix.pull
    case "human":
      return fix.outcomes.some((o) => o.status === "human")
    case "error":
      return fix.status === "failed" || fix.outcomes.some((o) => o.status === "failed")
  }
}

export function RunHistory({ fixes, titles }: { fixes: ReportFix[]; titles: Map<string, string> }) {
  const { t, lang } = useI18n()
  const [filter, setFilter] = useState<RunFilter>("all")
  const runs = fixes.map((fix, index) => ({ fix, number: fixes.length - index })).filter(({ fix }) => matches(fix, filter))
  function fixStatusText(fix: ReportFix): string {
    if (fix.status === "queued") return t("cr.status.queued")
    if (fix.status === "running") {
      const progress = fixProgress(fix)
      if (progress.total > 0 && progress.done >= progress.total) return t("cr.fixes.opening")
      return fix.progress && fix.progress.parts > 1 ? t("cr.fixes.progress", fix.progress) : t("cr.fix.fixing")
    }
    if (fix.status === "failed") return t("cr.fix.error")
    return t("cr.rv.run.noPR")
  }
  return (
    <div className="rv-body">
      <div className="rv-switch" role="group" aria-label={t("cr.rv.history")}>
        {runFilters.map((key) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {t(`cr.rv.run.${key}`)} <b>{fixes.filter((fix) => matches(fix, key)).length}</b>
          </button>
        ))}
      </div>
      <p className="rv-context">{t("cr.rv.run.context")}</p>
      {!runs.length && (
        <p className="rv-no-runs" role="status">
          {t("cr.rv.run.empty")}
        </p>
      )}
      <ol className="rv-timeline">
        {runs.map(({ fix, number }) => {
          const pullUrl = fix.pull && githubLink(fix.pull.url)
          const active = isActiveFix(fix)
          const counts = outcomeCounts(fix)
          const single = fix.scope === "finding" ? titles.get(fix.findingIds[0] ?? "") : undefined
          const progress = fixProgress(fix)
          return (
            <li key={fix.id} data-run={active ? "active" : fix.status === "failed" ? "failed" : fix.pull ? "pull" : "done"}>
              <span className="rv-index" aria-label={t("cr.rv.run.number", { number })}>
                {String(number).padStart(2, "0")}
              </span>
              <div className="rv-run">
                <div className="rv-run-line">
                  <div className="rv-run-text">
                    <div className="rv-time">
                      <time dateTime={fix.createdAt}>{formatDate(fix.createdAt, lang)}</time> · @{fix.requestedBy}
                    </div>
                    <h3>
                      {single !== undefined ? (
                        <Html as="span" html={inlineMarkdown(single)} />
                      ) : (
                        t("cr.fixes.all", { count: fix.findingIds.length })
                      )}
                    </h3>
                  </div>
                  {typeof fix.usage?.costUsd === "number" && (
                    <span className="rv-expense" title={t("cr.fixes.cost", { cost: usd(fix.usage.costUsd) })}>
                      ≈ {usd(fix.usage.costUsd)}
                    </span>
                  )}
                </div>
                <div className="rv-outcomes">
                  {OUTCOME_ORDER.filter((k) => counts[k] > 0).map((k) => (
                    <span key={k} data-outcome={k}>
                      {t(`cr.rv.outcome.${k}`)} <strong>{counts[k]}</strong>
                    </span>
                  ))}
                  {fix.pull && pullUrl ? (
                    <a className="rv-pr" href={pullUrl} rel="noopener noreferrer">
                      {t("cr.fixes.pull", { number: fix.pull.number })} ↗
                    </a>
                  ) : (
                    <span className="rv-run-state">{fix.pull ? t("cr.fixes.pull", { number: fix.pull.number }) : fixStatusText(fix)}</span>
                  )}
                </div>
                {active && (
                  <>
                    <ProgressBar percent={progress.percent} label={t("cr.fixes.title")} />
                    <p className="rv-time">
                      {t("cr.fixes.percent", { done: progress.done, total: progress.total, fixed: progress.fixed })} · {progress.percent}%
                    </p>
                  </>
                )}
                {fix.status === "failed" && fix.error && <p className="rv-warning">{fix.error}</p>}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export function TechnicalReport({ report, result, anchor }: { report: ProjectReport; result: ProjectResult; anchor: AnchorCheck }) {
  const { t, lang } = useI18n()
  const { coverage, usage, anchor: record } = report
  const txUrl = record ? anchorTxUrl(record) : null
  const contractUrl = record ? anchorContractUrl(record) : null
  const sections = [
    { key: "diagnosis", label: t("cr.rv.diagnosis") },
    ...(result.recommendations.length
      ? [{ key: "recommendations", label: t("cr.rv.recommendations"), count: result.recommendations.length }]
      : []),
    { key: "architecture", label: t("cr.architecture") },
    ...(result.strengths.length ? [{ key: "strengths", label: t("cr.strengths"), count: result.strengths.length }] : []),
  ]
  const [section, setSection] = useState("diagnosis")
  const current = sections.find((item) => item.key === section) ?? sections[0]!
  return (
    <div className="rv-body">
      <div className="rv-facts">
        {coverage && (
          <div>
            <div className="rv-label">
              <OrbitIcon name="list" />
              {t("cr.rv.coverage")}
            </div>
            <strong>
              {coverage.filesRead} / {coverage.filesTotal}
            </strong>
            {coverage.filesTotal > 0 && <progress value={coverage.filesRead} max={coverage.filesTotal} aria-label={t("cr.rv.coverage")} />}
            <small>{t("cr.rv.characters", { read: compact(coverage.charsRead, lang), total: compact(coverage.charsTotal, lang) })}</small>
          </div>
        )}
        {typeof usage?.costUsd === "number" && (
          <div>
            <div className="rv-label">
              <OrbitIcon name="coin" />
              {t("cr.rv.cost")}
            </div>
            <strong>≈ {usd(usage.costUsd)}</strong>
            <small>{t("cr.rv.excludes")}</small>
          </div>
        )}
        <div className="cr-facts">
          <div className="rv-label">
            <OrbitIcon name="shield" />
            {t("cr.rv.stellar")}
          </div>
          {anchor === "verified" && record ? (
            <>
              <strong className="rv-verified">{t("cr.rv.verified")}</strong>
              <small>
                {record.network} · {t("cr.rv.record", { number: record.seq })}
              </small>
              {(txUrl || contractUrl) && (
                <div className="rv-links">
                  {txUrl && (
                    <a href={txUrl} rel="noopener noreferrer">
                      {t("cr.anchor.transaction")}
                      {record.txHash ? " " + shortId(record.txHash, 6, 6) : ""} ↗
                    </a>
                  )}
                  {contractUrl && (
                    <a href={contractUrl} rel="noopener noreferrer">
                      {t("cr.anchor.contract")}
                      {record.contractId ? " " + shortId(record.contractId) : ""} ↗
                    </a>
                  )}
                </div>
              )}
            </>
          ) : (
            <small className={anchor === "mismatch" ? "rv-warning" : ""}>
              {anchor === "mismatch" ? t("cr.rv.mismatch") : anchor === "unrecorded" ? t("cr.anchor.unrecorded") : t("cr.anchor.unknown")}
            </small>
          )}
        </div>
      </div>
      <div className="rv-switch" role="group" aria-label={t("cr.rv.original")}>
        {sections.map((item) => (
          <button type="button" key={item.key} aria-pressed={item.key === current.key} onClick={() => setSection(item.key)}>
            {item.label}
            {item.count !== undefined && <b>{item.count}</b>}
          </button>
        ))}
      </div>
      <section className="rv-reading" aria-label={current.label}>
        {current.key === "diagnosis" && (
          <>
            <div className="rv-baseline">
              <span>{t(`cr.risk.${result.risk}`)}</span>
              {result.findings.length === 1 ? t("cr.findings.one") : t("cr.findings.other", { count: result.findings.length })}
              {report.sha && <code>{report.sha.slice(0, 7)}</code>}
            </div>
            <Html className="cr-md" html={markdown(result.summary)} />
          </>
        )}
        {current.key === "recommendations" && (
          <>
            <p className="rv-context">{t("cr.rv.context")}</p>
            <ol className="rv-points">
              {result.recommendations.map((item, i) => (
                <li key={i}>
                  <span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                  <Html html={inlineMarkdown(item)} />
                </li>
              ))}
            </ol>
          </>
        )}
        {current.key === "architecture" && <Html className="cr-md" html={markdown(result.architecture)} />}
        {current.key === "strengths" && (
          <ul className="rv-points">
            {result.strengths.map((item, i) => (
              <li key={i}>
                <span aria-hidden="true">✓</span>
                <Html html={inlineMarkdown(item)} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
