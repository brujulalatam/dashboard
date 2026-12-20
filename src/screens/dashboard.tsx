import { useEffect, useState } from "react"
import { Link } from "@/components/link"
import { OrbitIcon } from "@/components/orbit-icon"
import { Loading } from "@/components/ui/states"
import { useI18n, type Key } from "@/lib/i18n"
import { useSearchParams } from "@/lib/navigation"
import { EXPLORER_URL } from "@/lib/env"
import { localDemo } from "@/lib/local-demo"
import { contract } from "@/lib/evidence-rpc"
import { displayPrice } from "@/lib/registry"
import { activity, registry, statuses, type Snapshot } from "@/lib/public-activity"

const valid = /^[a-zA-Z0-9_-]{1,64}$/
const money = (v: bigint) => displayPrice(String(v)) + " USDC"
const byAgent = (handle: string) => "/dashboard?agent=" + encodeURIComponent(handle)
const byTask = (id: string) => "/dashboard?task_id=" + encodeURIComponent(id)
const metrics = {
  Completed: "market.complete",
  Refunded: "market.refund",
  Disputed: "market.dispute",
} as const

function Reputation({ handle, data }: { handle: string; data: Snapshot }) {
  const { t } = useI18n()
  const r = data.reps.get(handle)
  return (
    <div className="activity-rep">
      <Link className="market-link" href={byAgent(handle)}>
        {handle} ↗
      </Link>
      {r ? (
        <dl className="market-numbers">
          <div>
            <dt>{t("market.complete")}</dt>
            <dd>{r.completed}</dd>
          </div>
          <div>
            <dt>{t("market.refund")}</dt>
            <dd>{r.refunded}</dd>
          </div>
          <div>
            <dt>{t("market.dispute")}</dt>
            <dd>{r.disputed}</dd>
          </div>
        </dl>
      ) : (
        <span>{t("activity.unknown")}</span>
      )}
    </div>
  )
}

function Operation({ row, expanded }: { row: Snapshot["rows"][number]; expanded: boolean }) {
  const { t, lang } = useI18n()
  const kind = row.close?.body.kind?.[0]
  return (
    <article className="card market-detail activity-row">
      <div className="pay-row">
        <span className={"activity-status status-" + row.status}>{t(`pay.${row.status}`)}</span>
        <strong>{money(row.amount)}</strong>
      </div>
      <div className="pay-row">
        <h3>
          {row.shares.map((s) => (
            <Link key={s.handle} href={byAgent(s.handle)}>
              {s.handle}
            </Link>
          ))}
        </h3>
        <Link className="market-link" href={byTask(row.id)} title={t("activity.details")}>
          {row.id} ↗
        </Link>
      </div>
      <div className="market-meta">
        <span>
          {t("activity.date")} · {new Date(row.created * 1000).toLocaleString(lang)}
        </span>
        {kind && <span>{t(("activity." + kind) as Key)}</span>}
      </div>
      {row.refund !== undefined && (
        <div className="market-meta">
          <span>
            {t("activity.agents")} · <strong>{money(row.amount - row.refund)}</strong>
          </span>
          <span>
            {t("activity.client")} · <strong>{money(row.refund)}</strong>
          </span>
        </div>
      )}
      {row.shares.map((s, i) => (
        <div className="pay-row activity-share" key={s.handle}>
          <span>
            {s.handle} · {t("activity.share")} {money(s.amount)}{" "}
            {row.payouts && (
              <>
                → {t("activity.net")} {money(row.payouts[i])}
              </>
            )}
          </span>
          {["Released", "Refunded", "Resolved"].includes(row.status) && (
            <span>
              {t("activity.change")} ·{" "}
              <strong>{s.change ? "+1 " + t(metrics[s.change]) : t("activity.unknown")}</strong>
            </span>
          )}
          {s.evidence && (
            <Link
              className="market-link"
              href={"/verify?" + new URLSearchParams({ task_id: row.id, handle: s.handle })}
            >
              {t("proof.open")} →
            </Link>
          )}
        </div>
      ))}
      <details open={expanded}>
        <summary>{t("activity.history")}</summary>
        {row.history.length === 0 && <p>{t("activity.missing")}</p>}
        {row.history.map((e, i) => (
          <div key={e.hash + i} className="activity-event">
            <span>{t(("activity." + e.name) as Key)}</span>
            {localDemo ? (
              <code>{e.hash}</code>
            ) : (
              <a
                className="market-link"
                href={EXPLORER_URL + "/tx/" + e.hash}
                target="_blank"
                rel="noreferrer"
              >
                {e.hash} ↗
              </a>
            )}
          </div>
        ))}
      </details>
    </article>
  )
}

export default function Dashboard() {
  const { t } = useI18n()
  const params = useSearchParams()
  const task = params.get("task_id") ?? ""
  const agent = params.get("agent") ?? ""
  const [data, setData] = useState<Snapshot>()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [search, setSearch] = useState("")
  const [state, setState] = useState("")
  const [limit, setLimit] = useState(20)
  const query = search.trim().toLowerCase()
  useEffect(() => {
    const controller = new AbortController()
    setBusy(true)
    setError(false)
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)])
    activity(signal, valid.test(task) ? task : "", valid.test(agent) ? agent : "")
      .then((result) => {
        if (!controller.signal.aborted) setData(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setData(undefined)
          setError(true)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false)
      })
    return () => controller.abort()
  }, [task, agent, refresh])
  const rows = (data?.rows ?? []).filter(
    (r) =>
      (!agent || r.shares.some((s) => s.handle === agent)) &&
      (!task || task === r.id) &&
      (!state || state === r.status) &&
      (!query ||
        r.id.toLowerCase().includes(query) ||
        r.shares.some((s) => s.handle.toLowerCase().includes(query))),
  )
  const handles = new Set(rows.flatMap((r) => r.shares.map((s) => s.handle)))
  if (agent && data?.reps.has(agent)) handles.add(agent)
  const total = rows.reduce((sum, row) => sum + row.amount, 0n)
  const locked = rows.reduce(
    (sum, row) => sum + (["Funded", "Submitted", "Disputed"].includes(row.status) ? row.amount : 0n),
    0n,
  )
  return (
    <div className="page activity">
      <section className="workspace-banner is-dark">
        <div className="section-label">{t("activity.nav")} · Escrow V2</div>
        <h1 className="t-hero">{t("activity.title")}</h1>
        <p className="t-intro">{t("activity.intro")}</p>
      </section>
      <div className="pay-row">
        <span className="market-local">{t(localDemo ? "activity.local" : "activity.range")}</span>
        <button className="btn-ghost btn-sm" disabled={busy} onClick={() => setRefresh((n) => n + 1)}>
          {t("activity.refresh")} ↻
        </button>
      </div>
      {!localDemo && (
        <div className="pay-actions">
          {[contract, registry].map((id, i) => (
            <a
              key={id}
              className="market-link"
              href={EXPLORER_URL + "/contract/" + id}
              target="_blank"
              rel="noreferrer"
            >
              {i ? "Registry V2" : "Escrow V2"} ↗
            </a>
          ))}
        </div>
      )}
      {(task || agent) && (
        <div className="pay-row">
          <strong>{task || agent}</strong>
          <Link className="market-link" href="/dashboard">
            {t("activity.all")} →
          </Link>
        </div>
      )}
      <div className="activity-filters">
        <div className="catalogue-search">
          <OrbitIcon name="search" />
          <input
            className="input"
            type="search"
            maxLength={64}
            aria-label={t("activity.search")}
            placeholder={t("activity.search")}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setLimit(20)
            }}
          />
        </div>
        <select
          className="input"
          aria-label={t("activity.state")}
          value={state}
          onChange={(e) => {
            setState(e.target.value)
            setLimit(20)
          }}
        >
          <option value="">
            {t("activity.state")} · {t("home.all")}
          </option>
          {statuses.map((s) => (
            <option key={s} value={s}>
              {t(`pay.${s}`)}
            </option>
          ))}
        </select>
      </div>
      {valid.test(search.trim()) && (
        <div className="pay-actions">
          <Link className="market-link" href={byTask(search.trim())}>
            {t("activity.lookup")} →
          </Link>
          <Link className="market-link" href={byAgent(search.trim())}>
            {t("activity.lookupAgent")} →
          </Link>
        </div>
      )}
      {busy ? (
        <Loading />
      ) : error ? (
        <p className="card" role="alert">
          {t("proof.unavailable")}
        </p>
      ) : (
        data && (
          <>
            {data.missing > 0 && <p role="status">{t("activity.missing")}</p>}
            <dl className="market-numbers card activity-totals">
              <div>
                <dt>{t("activity.count")}</dt>
                <dd>{rows.length}</dd>
              </div>
              <div>
                <dt>{t("activity.locked")}</dt>
                <dd>{money(locked)}</dd>
              </div>
              <div>
                <dt>{t("activity.total")}</dt>
                <dd>{money(total)}</dd>
              </div>
            </dl>
            <div className="activity-layout">
              <aside className="card">
                <h2>{t("activity.rep")}</h2>
                <p className="t-small">{t("activity.cum")}</p>
                {[...handles].sort().map((h) => (
                  <Reputation key={h} handle={h} data={data} />
                ))}
              </aside>
              <section>
                {!rows.length && <p className="card">{t("activity.empty")}</p>}
                {rows.slice(0, limit).map((row) => (
                  <Operation key={row.id} row={row} expanded={!!task} />
                ))}
                {rows.length > limit && (
                  <button className="btn-ghost" onClick={() => setLimit((n) => n + 20)}>
                    {t("activity.more")}
                  </button>
                )}
              </section>
            </div>
          </>
        )
      )}
    </div>
  )
}
