/**
 * Hiring an agent with the money held by Trustless Work.
 *
 * One screen: who, what, and the terms next to the button. Pressing it agrees
 * the payment with the API and the wallet is asked for two signatures in a
 * row (create the contract, deposit). From there the payment panel takes over
 * and the address becomes the payment's own, so a reload goes on from there.
 */

import { useEffect, useId, useState } from "react"
import { Link } from "@/components/link"
import { EmptyState, ErrorState, Loading } from "@/components/ui/states"
import { forgetCachedBalance } from "@/lib/balance-cache"
import { NETWORK_LABEL } from "@/lib/env"
import { useI18n } from "@/lib/i18n"
import { useSearchParams } from "@/lib/navigation"
import { toUnits } from "@/lib/payments/amounts"
import { createPayment, PaymentError, readConfig } from "@/lib/payments/api"
import { duration, errorText, feeLabel } from "@/lib/payments/format"
import { NETWORK } from "@/lib/payments/network"
import type { Payment, PaymentsConfig } from "@/lib/payments/types"
import { canGetTestUsdc, getTestUsdc, readFunds, type Funds } from "@/lib/payments/usdc"
import { paymentHref } from "@/lib/payments/use-payment"
import { displayPrice, type Listing } from "@/lib/registry"
import { takePendingPrompt } from "@/lib/request-handoff"
import { useCatalogue } from "@/lib/use-catalogue"
import { getSavedWallet } from "@/lib/wallet"
import { PaymentFailure, PaymentPanel } from "@/screens/payments/payment-panel"
import { useLoad } from "@/screens/code-review/use-load"

const MAX_TASK = 20_000
/** What a test wallet gets: enough for a few jobs. */
const TEST_USDC = 50_000_000n

type Hireable = Listing & { record: NonNullable<Listing["record"]> }

/** The agents this server can be paid for: registered, active and with their delivery key set up. */
export function hireable(skills: Listing[], config: PaymentsConfig): Hireable[] {
  const served = new Set(config.agents)
  return skills.filter((s): s is Hireable => Boolean(s.record?.active) && served.has(s.id))
}

function AgentChoice({ agent, selected, onSelect }: { agent: Hireable; selected: boolean; onSelect: () => void }) {
  const { t } = useI18n()
  return (
    <label className="hire-agent">
      <input type="radio" name="agent" value={agent.id} checked={selected} onChange={onSelect} />
      <span className="hire-agent-text">
        <strong>{agent.name}</strong>
        {agent.description && <span className="t-small">{agent.description}</span>}
        {agent.record.reputation.completed > 0 && (
          <span className="t-small">{t("payment.hire.completed", { n: agent.record.reputation.completed })}</span>
        )}
      </span>
      <span className="price">{displayPrice(agent.record.max_price)}<small>USDC</small></span>
    </label>
  )
}

/** The wallet's USDC next to the price, and a way to get some on testnet. */
function Wallet({ price, funds, onChange }: { price: bigint; funds: Funds | null; onChange: () => void }) {
  const { t } = useI18n()
  const [state, setState] = useState<"idle" | "busy">("idle")
  const [error, setError] = useState<PaymentError | null>(null)
  if (!funds) return null
  const enough = funds.usdc >= price
  async function getUsdc() {
    const address = getSavedWallet()
    if (!address) return
    setState("busy")
    setError(null)
    try {
      await getTestUsdc(address, TEST_USDC)
      forgetCachedBalance(address)
      onChange()
    } catch (failure) {
      setError(failure instanceof PaymentError ? failure : new PaymentError("offline", String(failure)))
    } finally {
      setState("idle")
    }
  }
  return (
    <>
      <div className="contract-line">
        <span>{t("payment.hire.balance")}</span>
        <strong>{displayPrice(String(funds.usdc))} USDC</strong>
      </div>
      {!enough && (
        <div className="hire-funds">
          <p className="t-small">{t(canGetTestUsdc ? "payment.hire.needTestUsdc" : "payment.hire.needUsdc")}</p>
          {canGetTestUsdc && (
            <button type="button" className="btn-ghost btn-sm" disabled={state === "busy"} onClick={getUsdc}>
              {t(state === "busy" ? "payment.hire.gettingUsdc" : "payment.hire.getUsdc")}
            </button>
          )}
          {error && <PaymentFailure error={error} />}
        </div>
      )}
    </>
  )
}

function HireForm({
  agents,
  config,
  onHired,
}: {
  agents: Hireable[]
  config: PaymentsConfig
  onHired: (payment: Payment) => void
}) {
  const { t, lang } = useI18n()
  const id = useId()
  const asked = useSearchParams().get("agent")
  const [selected, setSelected] = useState(() => agents.find((a) => a.id === asked)?.id ?? agents[0].id)
  const [task, setTask] = useState("")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<PaymentError | null>(null)
  const [funds, setFunds] = useState<Funds | null>(null)
  const [read, setRead] = useState(0)
  const agent = agents.find((a) => a.id === selected) ?? agents[0]
  const price = displayPrice(agent.record.max_price)

  // A request typed on the landing starts the form already written.
  useEffect(() => {
    const prompt = takePendingPrompt()
    if (prompt) setTask(prompt)
  }, [])
  useEffect(() => {
    const address = getSavedWallet()
    if (!address) return
    const controller = new AbortController()
    // Only a hint: without it the API still checks the balance.
    readFunds(address, controller.signal).then(setFunds, () => undefined)
    return () => controller.abort()
  }, [read])

  const short = funds !== null && funds.usdc < toUnits(price)
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (sending) return
    setSending(true)
    setError(null)
    try {
      const created = await createPayment(agent.id, task.trim())
      // The wallet opens right after this: the terms have to be the ones on the button. Who gets paid is checked
      // before the first signature, against the registry on Stellar (`requireRegisteredAgent`).
      if (created.agent !== agent.id || toUnits(created.amount_usdc) !== toUnits(price)) {
        throw new PaymentError("price_changed", `${created.amount_usdc} USDC for ${created.agent}`)
      }
      onHired(created)
    } catch (failure) {
      setError(failure instanceof PaymentError ? failure : new PaymentError("server", String(failure)))
      setSending(false)
    }
  }

  return (
    <form className="hire-layout" onSubmit={submit}>
      <div className="hire-fields">
        <fieldset className="card">
          <legend className="t-h3">{t("payment.hire.who")}</legend>
          {asked && !agents.some((a) => a.id === asked) && (
            <p className="t-small" role="status">{t("payment.hire.notServed", { agent: asked })}</p>
          )}
          <div className="hire-agents">
            {agents.map((a) => (
              <AgentChoice key={a.id} agent={a} selected={a.id === agent.id} onSelect={() => setSelected(a.id)} />
            ))}
          </div>
        </fieldset>
        <div className="card">
          <label className="t-h3" htmlFor={id}>{t("payment.hire.what")}</label>
          <textarea
            id={id}
            className="input"
            rows={6}
            required
            maxLength={MAX_TASK}
            value={task}
            placeholder={t("market.prompt")}
            onChange={(event) => setTask(event.target.value)}
          />
          {agent.examples && agent.examples.length > 0 && !task && (
            <div className="hire-examples">
              {agent.examples.slice(0, 3).map((example) => (
                <button key={example} type="button" className="chip" onClick={() => setTask(example)}>
                  {example}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <aside className="card hire-summary" aria-label={t("payment.hire.terms")}>
        <h2 className="t-h3">{t("payment.hire.terms")}</h2>
        <div>
          <div className="contract-line">
            <span>{t("payment.hire.price")}</span>
            <strong className="price">{price}<small>USDC</small></strong>
          </div>
          <div className="contract-line">
            <span>{t("payment.hire.deadline")}</span>
            <strong>{duration(config.delivery_seconds, lang)}</strong>
          </div>
          <div className="contract-line">
            <span>{t("payment.hire.holder")}</span>
            <strong>Trustless Work</strong>
          </div>
          <div className="contract-line">
            <span>{t("sign.network")}</span>
            <strong>Stellar {NETWORK_LABEL}</strong>
          </div>
          <Wallet price={toUnits(price)} funds={funds} onChange={() => setRead((n) => n + 1)} />
        </div>
        <button className="btn-primary" disabled={sending || !task.trim() || short}>
          {t(sending ? "payment.now.preparing" : "payment.hire.submit", { amount: price })}
        </button>
        {error && <PaymentFailure error={error} />}
        <ul className="hire-notes">
          <li>{t("payment.hire.noteSignatures")}</li>
          <li>{t("payment.hire.noteApprove")}</li>
          <li>{t("payment.hire.noteRefund", { fee: feeLabel(config.fee_bps, lang) })}</li>
        </ul>
      </aside>
    </form>
  )
}

export default function HirePayment() {
  const { t } = useI18n()
  const { state, reload } = useLoad(readConfig)
  const catalogue = useCatalogue()
  const [payment, setPayment] = useState<Payment | null>(null)

  function hired(next: Payment) {
    setPayment(next)
    // A reload from here opens this payment, not an empty form.
    window.history.replaceState(window.history.state, "", paymentHref(next.id))
    window.scrollTo({ top: 0 })
  }

  const config = state.status === "ready" ? state.data : null
  const agents = config ? hireable(catalogue.skills, config) : []
  let content
  if (payment && config) {
    content = (
      <>
        <PaymentPanel key={payment.id} initial={payment} config={config} start />
        <Link className="market-link" href="/hire">{t("pay.new")} →</Link>
      </>
    )
  } else if (state.status === "error" || catalogue.error || catalogue.warning === "market.offline") {
    const failure = state.status === "error" && state.error instanceof PaymentError ? errorText(state.error) : null
    content = (
      <ErrorState
        title={t("payment.load.title")}
        hint={t(failure?.key ?? "payment.error.offline")}
        detail={failure?.detail}
        onRetry={() => {
          reload()
          catalogue.retry()
        }}
      />
    )
  } else if (!config || catalogue.loading) {
    content = <Loading />
  } else if (!config.enabled || config.network !== NETWORK) {
    content = <EmptyState title={t("payment.off.title")} hint={t("payment.off.hint")} />
  } else if (!agents.length) {
    content = (
      <EmptyState title={t("payment.noAgents.title")} hint={t("payment.noAgents.hint")}>
        <Link className="btn-ghost btn-sm btn-inline" href="/agentes">{t("market.back")}</Link>
      </EmptyState>
    )
  } else {
    content = <HireForm agents={agents} config={config} onHired={hired} />
  }

  return (
    <div className="page">
      <section className="workspace-banner is-dark">
        <div className="section-label">{t("nav.hire")}</div>
        <h1 className="t-hero">{t("payment.hire.title")}</h1>
        <p className="t-intro">{t("payment.hire.intro")}</p>
      </section>
      {content}
    </div>
  )
}
