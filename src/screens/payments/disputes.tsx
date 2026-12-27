/**
 * Open disputes, for Brújula's admins: what was asked, what was delivered and
 * what the client says, next to the decision. The API moves the money, and it
 * refuses anyone who is not an admin.
 */

import { useId, useState } from "react"
import { DebateResultView } from "@/components/debate-result"
import { EmptyState, ErrorState, Loading } from "@/components/ui/states"
import { AccessClosed } from "@/components/access-closed"
import { useI18n } from "@/lib/i18n"
import { decideDispute, listDisputes } from "@/lib/payments/admin"
import { toUnits } from "@/lib/payments/amounts"
import { PaymentError } from "@/lib/payments/api"
import { errorText, when } from "@/lib/payments/format"
import type { Payment } from "@/lib/payments/types"
import { displayPrice } from "@/lib/registry"
import { humaniseResultMarkdown } from "@/lib/result-text"
import { PaymentFailure, StatePill } from "@/screens/payments/payment-panel"
import { useLoad } from "@/screens/code-review/use-load"

type Choice = "client" | "agent" | "split"

/** What goes back to the client, or null while the split is not a valid amount. */
export function clientShare(choice: Choice, amount: string, typed: string): string | null {
  if (choice === "client") return amount
  if (choice === "agent") return "0"
  try {
    const units = toUnits(typed.replace(",", "."))
    return units > 0n && units < toUnits(amount) ? displayPrice(String(units)) : null
  } catch {
    return null
  }
}

function Decision({ payment, onDecided }: { payment: Payment; onDecided: (payment: Payment) => void }) {
  const { t } = useI18n()
  const id = useId()
  const [choice, setChoice] = useState<Choice>("client")
  const [typed, setTyped] = useState("")
  const [note, setNote] = useState("")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<PaymentError | null>(null)
  const amount = payment.amount_usdc
  const share = clientShare(choice, amount, typed)
  const rest = share === null ? null : displayPrice(String(toUnits(amount) - toUnits(share)))

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (share === null || sending) return
    setSending(true)
    setError(null)
    try {
      onDecided(await decideDispute(payment.id, share, note.trim()))
    } catch (failure) {
      setError(failure instanceof PaymentError ? failure : new PaymentError("server", String(failure)))
      setSending(false)
    }
  }

  return (
    <form className="payment-dispute" onSubmit={submit}>
      <fieldset className="payment-choices" disabled={sending}>
        <legend>{t("disputes.decision")}</legend>
        {(["client", "agent", "split"] as const).map((value) => (
          <label key={value}>
            <input type="radio" name={`${id}-choice`} checked={choice === value} onChange={() => setChoice(value)} />
            {t(`disputes.choice.${value}`)}
          </label>
        ))}
      </fieldset>
      {choice === "split" && (
        <>
          <label htmlFor={`${id}-amount`}>{t("disputes.amount", { amount })}</label>
          <input
            id={`${id}-amount`}
            className="input"
            inputMode="decimal"
            required
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            aria-invalid={typed !== "" && share === null}
          />
        </>
      )}
      <label htmlFor={`${id}-note`}>{t("disputes.note")}</label>
      <textarea
        id={`${id}-note`}
        className="input"
        rows={3}
        required
        maxLength={2000}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      {share !== null && (
        <p className="t-small">{t("disputes.summary", { client: share, agent: rest!, handle: payment.agent })}</p>
      )}
      <div className="pay-actions">
        <button className="btn-primary" disabled={sending || share === null || !note.trim()}>
          {t(sending ? "disputes.sending" : "disputes.send")}
        </button>
      </div>
      {error && <PaymentFailure error={error} />}
    </form>
  )
}

function Dispute({ initial }: { initial: Payment }) {
  const { t, lang } = useI18n()
  const [payment, setPayment] = useState(initial)
  const automatic = payment.dispute?.kind !== "quality"
  return (
    <article className="card payment-main" aria-labelledby={`${payment.id}-title`}>
      <header className="payment-head">
        <div>
          <div className="section-label">{payment.id}</div>
          <h2 id={`${payment.id}-title`} className="t-h2">{payment.agent}</h2>
          {payment.dispute && <p className="t-small">{when(payment.dispute.opened_at, lang)}</p>}
        </div>
        <div className="payment-sum">
          <span className="price">{payment.amount_usdc}<small>USDC</small></span>
          <StatePill payment={payment} />
        </div>
      </header>
      {payment.dispute?.reason && (
        <blockquote className="payment-note">
          <strong>{t("disputes.reason")}</strong> {payment.dispute.reason}
        </blockquote>
      )}
      <details className="payment-task" open>
        <summary>{t("disputes.task")}</summary>
        <p className="pay-task">{payment.task}</p>
      </details>
      {payment.output && (
        <details className="payment-task">
          <summary>{t("payment.delivery.title")}</summary>
          <DebateResultView output={humaniseResultMarkdown(payment.output)} />
        </details>
      )}
      {payment.contract_url && (
        <a className="market-link" href={payment.contract_url} target="_blank" rel="noreferrer">
          {t("payment.proof.contract")} ↗
        </a>
      )}
      {payment.status !== "disputed" ? (
        <p role="status">{t("disputes.done")}</p>
      ) : automatic ? (
        <p className="t-small">{t("disputes.automatic")}</p>
      ) : (
        <Decision payment={payment} onDecided={setPayment} />
      )}
    </article>
  )
}

export default function Disputes({ signedIn, path }: { signedIn: boolean; path: string }) {
  const { t } = useI18n()
  const { state, reload } = useLoad(listDisputes, signedIn)
  const failure = state.status === "error"
    ? state.error instanceof PaymentError ? state.error : new PaymentError("offline", "")
    : null
  let content
  if (!signedIn || failure?.code === "signed_out") content = <AccessClosed reason="signed-out" returnTo={path} />
  else if (failure?.code === "not_approved") content = <EmptyState title={t("disputes.adminsOnly")} />
  else if (failure) {
    const { key, detail } = errorText(failure)
    content = <ErrorState title={t("payment.load.title")} hint={t(key)} detail={detail} onRetry={reload} />
  } else if (state.status !== "ready") content = <Loading />
  else if (!state.data.length) content = <EmptyState title={t("disputes.empty")} />
  else content = <div className="payment">{state.data.map((payment) => <Dispute key={payment.id} initial={payment} />)}</div>
  return (
    <div className="page">
      <section className="workspace-banner is-dark">
        <div className="section-label">{t("nav.escrows")}</div>
        <h1 className="t-hero">{t("disputes.title")}</h1>
        <p className="t-intro">{t("disputes.intro")}</p>
      </section>
      {content}
    </div>
  )
}
