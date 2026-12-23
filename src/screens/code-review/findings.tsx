import { useEffect, useState, type ReactNode } from "react"
import { OrbitIcon } from "@/components/orbit-icon"
import { Html } from "@/components/code-review/ui"
import { categoryKey, groupBySeverity, severityCounts } from "@/lib/code-review-format"
import { reportFixProgress, type FindingFixState } from "@/lib/code-review-fixes"
import { inlineMarkdown, redactSecrets } from "@/lib/code-review-markdown"
import type { ProjectFinding, ProjectResult } from "@/lib/code-review-types"
import { useI18n } from "@/lib/i18n"

const tabs = ["pending", "running", "proposal", "dismissed", "all"] as const
type Tab = (typeof tabs)[number]
type Status = Exclude<Tab, "all"> | "decision" | "failed"
function statusOf(state?: FindingFixState): Status {
  if (!state) return "pending"
  if (state.kind === "fixing") return "running"
  if (state.kind === "fixed") return state.pull ? "proposal" : "running"
  if (state.kind === "error" || state.status === "failed") return "failed"
  if (state.status === "human") return "decision"
  if (state.status === "not-a-problem") return "dismissed"
  // A completed run without a pull can still be retried.
  return "pending"
}
const bucket = (s: Status) => (s === "decision" || s === "failed" ? "pending" : s)
const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

type Props = {
  result: ProjectResult
  states: Map<string, FindingFixState>
  bulk: ReactNode
  children: (finding: ProjectFinding) => ReactNode
}

export function Findings({ result, states, bulk, children }: Props) {
  const { t, lang } = useI18n()
  const { findings } = result
  const counts = severityCounts(findings)
  const progress = reportFixProgress(
    findings.map((f) => f.id),
    states,
  )
  const rows = groupBySeverity(findings)
    .flatMap((group) => group.findings)
    .map((f) => {
      const state = states.get(f.id)
      const key = categoryKey(f.category)
      return { f, state, status: statusOf(state), category: key ? t(key) : f.category }
    })
  const total = (key: Tab) => (key === "all" ? rows.length : rows.filter((r) => bucket(r.status) === key).length)
  const [selected, setSelected] = useState<Tab | null>(null)
  const tab = selected ?? (total("pending") ? "pending" : total("running") ? "running" : "all")
  const [search, setSearch] = useState("")
  const [severity, setSeverity] = useState("")
  const [category, setCategory] = useState("")
  const [selectedStatus, setStatus] = useState("")
  const status = rows.some((r) => r.status === selectedStatus) ? selectedStatus : ""
  const [sort, setSort] = useState("priority")
  const [expanded, setExpanded] = useState<string | null>(null)
  const [filters, setFilters] = useState(false)
  const [target, setTarget] = useState("")
  const reset = () => {
    setSeverity("")
    setSearch("")
    setCategory("")
    setStatus("")
  }
  useEffect(() => {
    function reveal() {
      if (!location.hash.startsWith("#finding-")) return
      const id = location.hash.slice(9)
      const match = findings.find((f) => encodeURIComponent(f.id) === id)
      if (!match) return
      reset()
      setSelected("all")
      setExpanded(match.id)
      setTarget(match.id)
    }
    reveal()
    window.addEventListener("hashchange", reveal)
    return () => window.removeEventListener("hashchange", reveal)
    // Only follow the URL on initial load or navigation, never on a poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!target) return
    document.getElementById("finding-" + target)?.scrollIntoView?.({ block: "start" })
    setTarget("")
  }, [target])
  const query = normalize(search.trim())
  const visible = rows.filter(
    ({ f, status: s, category: label }) =>
      (tab === "all" || tab === bucket(s)) &&
      (!status || status === s) &&
      (!severity || f.severity === severity) &&
      (!category || f.category === category) &&
      (!query || normalize([redactSecrets(f.title), f.path + ":" + f.startLine, label].join(" ")).includes(query)),
  )
  if (sort === "path") visible.sort((a, b) => a.f.path.localeCompare(b.f.path, lang) || a.f.startLine - b.f.startLine)
  if (sort === "category") visible.sort((a, b) => a.category.localeCompare(b.category, lang))
  if (sort === "priority") visible.sort((a, b) => tabs.indexOf(bucket(a.status)) - tabs.indexOf(bucket(b.status)))
  const metrics = [
    ["total", findings.length, "list"],
    ["prepared", progress.fixed, "code"],
    ["decision", rows.filter((r) => r.status === "decision").length, "chat"],
    ["dismissed", total("dismissed"), "eye"],
  ] as const
  const filtered = [severity, category, status].filter(Boolean).length
  return (
    <>
      <section className="rv-overview" aria-label={t("cr.rv.progress")}>
        <div className="rv-metrics">
          {metrics.map(([key, value, icon]) => (
            <div key={key} data-state={key}>
              <span>
                <OrbitIcon name={icon} />
                {t(`cr.rv.${key}`)}
              </span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
        {progress.total > 0 && (
          <div className="rv-progress">
            <div>
              <strong>{t("cr.rv.progress")}</strong>
              <p>{t("cr.fixes.reportProgress", progress)}</p>
            </div>
            <div
              className="rv-bar"
              role="progressbar"
              aria-label={t("cr.rv.progress")}
              aria-valuenow={progress.percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              {Array.from({ length: Math.min(60, progress.total) }, (_, i) => (
                <i key={i} className={i < Math.round((Math.min(60, progress.total) * progress.fixed) / progress.total) ? "lit" : ""} />
              ))}
            </div>
            <b>{progress.percent}%</b>
          </div>
        )}
        <p className="rv-note">{t("cr.rv.notice")}</p>
        <div className="rv-breakdown">
          <span>
            {t("cr.rv.initial")} · {t(`cr.risk.${result.risk}`)}
          </span>
          {counts.map(({ severity: s, count }) => (
            <button
              type="button"
              key={s}
              data-level={s}
              aria-pressed={severity === s}
              onClick={() => {
                reset()
                setSelected("all")
                setSeverity(severity === s ? "" : s)
              }}
            >
              {t(`cr.severity.${s}`)} <b>{count}</b>
            </button>
          ))}
        </div>
      </section>
      <section className="rv-explorer">
        <div className="rv-heading">
          <h2>{t("cr.findingsTitle")}</h2>
          <span aria-live="polite">{t("cr.rv.attention", { count: total("pending") })}</span>
        </div>
        {findings.length === 0 ? (
          <p>{t("cr.noFindings")}</p>
        ) : (
          <>
            <div className="rv-tools">
              <div className="rv-tabs">
                {tabs.map((key) => (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={tab === key}
                    onClick={() => {
                      setSelected(key)
                      setStatus("")
                    }}
                  >
                    {t(`cr.rv.tab.${key}`)} <b>{total(key)}</b>
                  </button>
                ))}
              </div>
              <div className="rv-search">
                <label>
                  <OrbitIcon name="search" />
                  <input
                    type="search"
                    aria-label={t("cr.rv.search")}
                    placeholder={t("cr.rv.search")}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <button type="button" aria-expanded={filters} onClick={() => setFilters(!filters)}>
                  <OrbitIcon name="bars" />
                  {t("cr.rv.filters")}
                  {filtered ? " (" + filtered + ")" : ""}
                </button>
                <select aria-label={t("cr.rv.sort")} value={sort} onChange={(e) => setSort(e.target.value)}>
                  {(["priority", "severity", "path", "category"] as const).map((k) => (
                    <option key={k} value={k}>
                      {t(`cr.rv.${k}`)}
                    </option>
                  ))}
                </select>
              </div>
              {filters && (
                <div className="rv-selects">
                  <select
                    aria-label={t("cr.rv.status")}
                    value={status}
                    onChange={(e) => {
                      setSelected("all")
                      setStatus(e.target.value)
                    }}
                  >
                    <option value="">{t("cr.rv.status")}</option>
                    {[...new Set(rows.map((r) => r.status))].map((k) => (
                      <option key={k} value={k}>
                        {t(`cr.rv.state.${k}`)}
                      </option>
                    ))}
                  </select>
                  <select aria-label={t("cr.rv.severity")} value={severity} onChange={(e) => setSeverity(e.target.value)}>
                    <option value="">{t("cr.rv.severity")}</option>
                    {counts.map(({ severity: s }) => (
                      <option key={s} value={s}>
                        {t(`cr.severity.${s}`)}
                      </option>
                    ))}
                  </select>
                  <select aria-label={t("cr.rv.category")} value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="">{t("cr.rv.category")}</option>
                    {[...new Map(rows.map((r) => [r.f.category, r.category]))].map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <select disabled aria-label={t("cr.rv.difficulty")}>
                    <option>{t("cr.rv.difficulty")}</option>
                  </select>
                </div>
              )}
              {(filtered > 0 || query) && (
                <div className="rv-applied">
                  <span role="status">{t("cr.rv.results", { count: visible.length })}</span>
                  <button type="button" onClick={reset}>
                    {t("cr.rv.clear")}
                  </button>
                </div>
              )}
            </div>
            {!visible.length && (
              <div className="rv-empty">
                <p>{t("cr.rv.empty")}</p>
                <button
                  type="button"
                  className="btn-ghost btn-inline"
                  onClick={() => {
                    reset()
                    setSelected("all")
                  }}
                >
                  {t("cr.rv.show")}
                </button>
              </div>
            )}
            {visible.map(({ f, state, status: s, category: label }) => {
              const open = expanded === f.id
              const options = state?.kind === "outcome" ? state.options.length : 0
              return (
                <div className="cr-finding rv-card" id={"finding-" + f.id} key={f.id}>
                  <div className="rv-row">
                    <div>
                      <div className="rv-tags">
                        <span data-state={s}>{t(`cr.rv.state.${s}`)}</span>
                        <span data-level={f.severity}>{t(`cr.severity.${f.severity}`)}</span>
                        <span>{t("cr.rv.difficulty")}</span>
                      </div>
                      <h3 id={"title-" + f.id}>
                        <Html as="span" html={inlineMarkdown(f.title)} />
                      </h3>
                      <div className="rv-loc">
                        {label} ·{" "}
                        <code>
                          {f.path}:{f.startLine}
                          {f.endLine > f.startLine && "–" + f.endLine}
                        </code>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={"detail-" + f.id}
                      aria-describedby={"title-" + f.id}
                      onClick={() => setExpanded(open ? null : f.id)}
                    >
                      {open ? t("cr.rv.close") : options ? t("cr.rv.options", { count: options }) : t("cr.rv.details")}{" "}
                      <span aria-hidden="true">⌄</span>
                    </button>
                  </div>
                  <div id={"detail-" + f.id} className="rv-detail" hidden={!open}>
                    {children(f)}
                  </div>
                </div>
              )
            })}
            {bulk}
          </>
        )}
      </section>
    </>
  )
}
