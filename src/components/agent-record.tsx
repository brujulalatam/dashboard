import { useI18n } from "@/lib/i18n"
import { realAgents, localDemo, testnetPreview } from "@/lib/local-demo"
import { trustlessWork } from "@/lib/payments/provider"
import { displayPrice, type Listing } from "@/lib/registry"

export function agentDestination(handle: string, from: "catalogue" | "detail") {
  if (localDemo || testnetPreview)
    return from === "catalogue" ? agentUrl(handle) : "/hire?agent=" + encodeURIComponent(handle)
  if (handle === "pm-planner") return "/pm"
  if (handle.startsWith("knowledge-")) return "/knowledge"
  if (trustlessWork) return "/hire?agent=" + encodeURIComponent(handle)
  if (handle === "adr-debate") return "/debate"
  return "/hire"
}

export const agentUrl = (handle: string) => "/explore?agent=" + encodeURIComponent(handle)

export function MarketNotice({
  warning,
  retry,
}: {
  warning?: "live.offline" | "live.locked" | "market.offline" | "market.missingSkills"
  retry: () => void
}) {
  const { t } = useI18n()
  return (
    <>
      {testnetPreview && <p className="market-local">{t(realAgents ? "live.label" : "lab.label")}</p>}
      {localDemo && <p className="market-local">{t("market.local")}</p>}
      {warning && (
        <div className="request-note" role="status">
          {t(warning)}
          <button type="button" className="btn-ghost btn-sm" onClick={retry}>
            {t("common.retry")}
          </button>
        </div>
      )}
    </>
  )
}

export function AgentStats({ agent }: { agent: Listing }) {
  const { t } = useI18n()
  const a = agent.record
  return (
    <div className="agent-stats">
      <div className="market-meta">
        <span className={agent.available ? "is-available" : ""}>
          {t(
            !a
              ? "market.missing"
              : !a.active
                ? "market.inactive"
                : !agent.available
                  ? "market.unavailable"
                  : "market.active",
          )}
        </span>
        {a && (
          <span>
            {t("market.max")} <strong>{displayPrice(a.max_price)} USDC</strong>
          </span>
        )}
      </div>
      {a && (
        <dl className="market-numbers">
          <div>
            <dt>{t("market.complete")}</dt>
            <dd>{a.reputation.completed}</dd>
          </div>
          <div>
            <dt>{t("market.refund")}</dt>
            <dd>{a.reputation.refunded}</dd>
          </div>
          <div>
            <dt>{t("market.dispute")}</dt>
            <dd>{a.reputation.disputed}</dd>
          </div>
        </dl>
      )}
    </div>
  )
}
