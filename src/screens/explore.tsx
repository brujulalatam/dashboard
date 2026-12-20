import { Checkout } from "@/screens/local-payments"
import { useEffect, useState } from "react"
import { useI18n } from "@/lib/i18n"
import { useSearchParams } from "@/lib/navigation"
import { localDemo, testnetPreview } from "@/lib/local-demo"
import { EXPLORER_URL } from "@/lib/env"
import { Link } from "@/components/link"
import { useCatalogue } from "@/lib/use-catalogue"
import type { Listing } from "@/lib/registry"
import { MarketNotice, AgentStats, agentUrl, agentDestination } from "@/components/agent-record"
import { EmptyState, ErrorState, Loading } from "@/components/ui/states"
import { readPendingRequest } from "@/lib/request-handoff"

function Draft({ agent }: { agent: Listing }) {
  const { t } = useI18n()
  const key = "brujula:draft:" + agent.id
  const [task, setTask] = useState("")
  const [result, setResult] = useState<"market.failed" | "market.saved" | null>(null)
  useEffect(() => {
    try {
      setTask(sessionStorage.getItem(key) ?? readPendingRequest()?.prompt ?? "")
    } catch {
      setTask("")
    }
  }, [key])
  return (
    <>
      <form
        className="market-draft"
        onSubmit={(e) => {
          e.preventDefault()
          if (!task.trim()) return
          try {
            sessionStorage.setItem(key, task.trim())
            setResult("market.saved")
          } catch {
            setResult("market.failed")
          }
        }}
      >
        <label htmlFor="task">{t("market.draft")}</label>
        <textarea
          className="input"
          id="task"
          value={task}
          rows={4}
          maxLength={20000}
          placeholder={t("market.prompt")}
          onChange={(e) => {
            setTask(e.target.value)
            setResult(null)
          }}
        />
        {!localDemo && !testnetPreview && <p className="t-small">{t("market.preview")}</p>}
        <button className="btn-primary" disabled={!task.trim()}>
          {t("market.save")}
        </button>
        {result && <p role="status">{t(result)}</p>}
      </form>
      {(localDemo || testnetPreview) && <Checkout agent={agent} task={task} />}
    </>
  )
}
export default function ExplorePage({ preview = false }: { preview?: boolean } = {}) {
  const { t } = useI18n()
  const handle = useSearchParams().get("agent") ?? undefined
  const { skills, loading, warning, error, contract, retry } = useCatalogue(handle)
  return (
    <div className="page catalogue">
      <Link className="market-link" href="/agentes">
        ← {t(preview ? "market.change" : "market.back")}
      </Link>
      <section style={{ padding: "24px 0" }}>
        <div className="section-label">{t("explore.kicker")}</div>
        <h1 className="t-h2">{t(preview ? "market.title" : "explore.title")}</h1>
      </section>
      <MarketNotice warning={warning} retry={retry} />
      {loading ? (
        <Loading />
      ) : error ? (
        <>
          <ErrorState title={t("explore.error")} detail={error} />
          <button className="btn-ghost" onClick={retry}>
            {t("common.retry")}
          </button>
        </>
      ) : !skills.length ? (
        <EmptyState title={t(handle ? "market.unknown" : "explore.empty")} />
      ) : (
        skills.map((s) => (
          <article key={s.id} className="card market-detail">
            <div className="section-label">{s.id}</div>
            <h2 className="t-h2">{s.name}</h2>
            <p className="t-small">{s.description}</p>
            <div className="market-tags">
              {s.tags?.map((tag) => (
                <span key={tag} className="tag">
                  {tag}
                </span>
              ))}
            </div>
            <AgentStats agent={s} />
            {s.record && <Link className="market-link" href={"/dashboard?agent="+encodeURIComponent(s.id)}>{t("activity.view")} →</Link>}
            {s.record && (
              <>
                <p className="t-small">{t("market.capHint")}</p>
                <details open={Boolean(handle && !preview)}>
                  <summary>{t(localDemo ? "market.demo" : "market.technical")}</summary>
                  <dl className="market-identity">
                    <dt>{t("market.owner")}</dt>
                    <dd>{s.record.owner}</dd>
                    <dt>{t("market.payout")}</dt>
                    <dd>{s.record.payout}</dd>
                    <dt>{t("market.delivery")}</dt>
                    <dd>{s.record.delivery_key}</dd>
                    <dt>{t("market.arbiters")}</dt>
                    <dd>
                      {s.record.arbiters.map((a) => (
                        <div key={a}>{a}</div>
                      ))}
                    </dd>
                  </dl>
                </details>
                {!localDemo && contract && (
                  <a
                    className="market-link"
                    href={EXPLORER_URL + "/contract/" + contract}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("explore.verifyOn")} ↗
                  </a>
                )}
              </>
            )}
            {!handle ? (
              <Link className="market-link" href={agentUrl(s.id)}>
                {t("market.view")} →
              </Link>
            ) : (
              s.available &&
              (preview ? (
                <Draft agent={s} />
              ) : (
                <Link className="btn-primary btn-sm" href={agentDestination(s.id, "detail")}>
                  {t("market.select")} →
                </Link>
              ))
            )}
          </article>
        ))
      )}
    </div>
  )
}
