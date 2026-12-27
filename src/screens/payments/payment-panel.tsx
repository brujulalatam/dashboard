/**
 * One payment, from the first signature to the last: what is going on, what
 * the client can do, the delivery and the proof. The same panel serves the
 * hire screen and the payments screen, so there is one place that knows what
 * each state means.
 */

import { useEffect, useId, useRef, useState } from "react"
import { DebateResultView } from "@/components/debate-result"
import { Link } from "@/components/link"
import { useI18n, type Key } from "@/lib/i18n"
import { readZip, type PaymentError } from "@/lib/payments/api"
import { afterFee, errorText, feeLabel, stateOf, when } from "@/lib/payments/format"
import type { Payment, PaymentsConfig, PaymentSummary, Step, WorkStage } from "@/lib/payments/types"
import { usePayment, type Activity, type PaymentControls } from "@/lib/payments/use-payment"
import { humaniseResultMarkdown } from "@/lib/result-text"

export function StatePill({ payment }: { payment: PaymentSummary }) {
  const { t } = useI18n()
  const { key, tone } = stateOf(payment)
  return <span className={`activity-status ${tone}`}>{t(key)}</span>
}

export function PaymentFailure({ error, children }: { error: PaymentError; children?: React.ReactNode }) {
  const { t } = useI18n()
  const { key, detail } = errorText(error)
  return (
    <div className="payment-error" role="alert">
      <p>{t(key)}</p>
      {detail && <code>{detail}</code>}
      {children}
    </div>
  )
}

// ── Where it is ─────────────────────────────────────────────────────────

function progressOf(payment: Payment): { at: number; last: Key } {
  const last = payment.outcome === "refunded" ? "payment.track.refund" : "payment.track.pay"
  switch (payment.status) {
    case "draft":
    case "deployed": return { at: 0, last }
    case "funded": return { at: 1, last }
    case "delivered": return { at: 2, last }
    case "approved": return { at: 3, last }
    case "disputed": return { at: payment.delivered_at ? 2 : 1, last }
    default: return { at: 4, last }
  }
}

function Track({ payment }: { payment: Payment }) {
  const { t } = useI18n()
  const { at, last } = progressOf(payment)
  const steps: Key[] = ["payment.track.deposit", "payment.track.work", "payment.track.review", last]
  return (
    <ol className="payment-track" aria-label={t("payment.track.label")}>
      {steps.map((key, i) => (
        <li key={key} data-done={i < at || undefined} aria-current={i === at ? "step" : undefined}>
          {t(key)}
        </li>
      ))}
    </ol>
  )
}

const WALLET: Record<Step, Key> = {
  deploy: "payment.sign.deploy",
  fund: "payment.sign.fund",
  approve: "payment.sign.approve",
  release: "payment.sign.release",
  dispute: "payment.sign.dispute",
}
const WORK: Record<WorkStage, Key> = {
  working: "payment.now.working",
  recording: "payment.now.recording",
  returning: "payment.now.returning",
}

/** What is happening this second. Always in the page, so a screen reader hears each change. */
function Now({ activity, payment }: { activity: Activity; payment: Payment }) {
  const { t } = useI18n()
  let text = ""
  if (activity.kind === "working") text = t(WORK[activity.stage])
  if (activity.kind === "signing") {
    const { phase, step } = activity
    text =
      phase === "signing" ? t(WALLET[step], { amount: payment.amount_usdc })
      : t(phase === "preparing" ? "payment.now.preparing" : "payment.now.sending")
  }
  return (
    <div className="payment-now" role="status" data-idle={!text || undefined}>
      {text && (
        <>
          <span className="spinner" aria-hidden="true" />
          {activity.kind === "signing" && activity.of > 1 && (
            <strong>{t("payment.signature", { n: activity.n, total: activity.of })}</strong>
          )}
          <span>{text}</span>
        </>
      )}
    </div>
  )
}

/** The state in a sentence or two: what it means for the money, and what comes next. */
function useStory(payment: Payment, config: PaymentsConfig): { title: string; body: string } {
  const { t, lang } = useI18n()
  const vars = {
    agent: payment.agent,
    amount: payment.amount_usdc,
    fee: feeLabel(config.fee_bps, lang),
    net: afterFee(payment.amount_usdc, config.fee_bps),
    date: when(payment.review_ends_at ?? payment.deadline ?? 0, lang),
  }
  const story = (title: Key, body: Key, more = {}) => ({ title: t(title, vars), body: t(body, { ...vars, ...more }) })
  switch (payment.status) {
    case "draft": return story("payment.draft.title", "payment.draft.body")
    case "deployed": return story("payment.deployed.title", "payment.deployed.body")
    case "funded":
      return payment.work === "failed"
        ? story("payment.returning.title", "payment.returning.body")
        : story("payment.funded.title", "payment.funded.body")
    case "delivered":
      return story("payment.delivered.title", payment.review_ends_at ? "payment.delivered.bodyUntil" : "payment.delivered.body")
    case "approved": return story("payment.approved.title", "payment.approved.body")
    case "released": return story("payment.released.title", "payment.released.body")
    case "disputed":
      return payment.dispute?.kind === "quality"
        ? story("payment.disputed.title", "payment.disputed.body")
        : story("payment.returning.title", "payment.returning.body")
    case "resolved":
      if (payment.outcome === "refunded") return story("payment.refunded.title", "payment.refunded.body")
      if (payment.outcome === "split") {
        return story("payment.split.title", "payment.split.body", {
          net: afterFee(payment.client_amount_usdc ?? "0", config.fee_bps),
        })
      }
      return story("payment.released.title", "payment.settled.body")
  }
}

// ── What the client can do ──────────────────────────────────────────────

const MIN_REASON = 10
const MAX_REASON = 2000

function DisputeForm({ onSend, onCancel }: { onSend: (reason: string) => void; onCancel: () => void }) {
  const { t } = useI18n()
  const id = useId()
  const [reason, setReason] = useState("")
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => field.current?.focus(), [])
  return (
    <form
      className="payment-dispute"
      onSubmit={(event) => {
        event.preventDefault()
        onSend(reason.trim())
      }}
    >
      <label htmlFor={id}>{t("payment.dispute.label")}</label>
      <textarea
        ref={field}
        id={id}
        className="input"
        rows={4}
        minLength={MIN_REASON}
        maxLength={MAX_REASON}
        required
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        aria-describedby={`${id}-hint`}
      />
      <p id={`${id}-hint`} className="t-small">{t("payment.dispute.hint")}</p>
      <div className="pay-actions">
        <button className="btn-primary" disabled={reason.trim().length < MIN_REASON}>{t("payment.dispute.send")}</button>
        <button type="button" className="btn-ghost" onClick={onCancel}>{t("common.cancel")}</button>
      </div>
    </form>
  )
}

function Actions({ controls }: { controls: PaymentControls }) {
  const { t } = useI18n()
  const { payment, activity } = controls
  const [disputing, setDisputing] = useState(false)
  const busy = activity.kind !== "idle"
  const amount = payment.amount_usdc
  switch (payment.status) {
    case "draft":
    case "deployed":
      return (
        <div className="pay-actions">
          <button className="btn-primary" disabled={busy} onClick={controls.hire}>
            {t(payment.status === "draft" ? "payment.action.hire" : "payment.action.fund", { amount })}
          </button>
        </div>
      )
    case "delivered":
      if (disputing && !busy) {
        return <DisputeForm onSend={controls.dispute} onCancel={() => setDisputing(false)} />
      }
      return (
        <>
          <div className="pay-actions">
            <button className="btn-primary" disabled={busy} onClick={controls.pay}>
              {t("payment.action.pay", { amount })}
            </button>
            <button className="btn-ghost" disabled={busy} onClick={() => setDisputing(true)}>
              {t("payment.action.dispute")}
            </button>
          </div>
          <p className="t-small">{t("payment.action.payHint")}</p>
        </>
      )
    case "approved":
      return (
        <div className="pay-actions">
          <button className="btn-primary" disabled={busy} onClick={controls.pay}>
            {t("payment.action.release", { amount })}
          </button>
        </div>
      )
    default:
      return null
  }
}

// ── The delivery and the proof ──────────────────────────────────────────

function saveZip(data: BlobPart, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type: "application/zip" }))
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function Delivery({ payment }: { payment: Payment }) {
  const { t } = useI18n()
  const [zip, setZip] = useState<"idle" | "loading" | "failed">("idle")
  if (!payment.output) return null
  async function download() {
    setZip("loading")
    try {
      saveZip(await readZip(payment.id), `${payment.id}.zip`)
      setZip("idle")
    } catch {
      setZip("failed")
    }
  }
  return (
    <section className="payment-delivery" aria-labelledby={`${payment.id}-delivery`}>
      <div className="pay-row">
        <h3 id={`${payment.id}-delivery`} className="t-h3">{t("payment.delivery.title")}</h3>
        <div className="pay-actions">
          <button type="button" className="market-link" disabled={zip === "loading"} onClick={download}>
            {t(zip === "loading" ? "common.loading" : "proof.downloadZip")} ↓
          </button>
          <Link className="market-link" href={`/verify?payment=${encodeURIComponent(payment.id)}`}>
            {t("proof.open")} →
          </Link>
        </div>
      </div>
      {zip === "failed" && <p className="t-small" role="alert">{t("payment.delivery.zipFailed")}</p>}
      <DebateResultView output={humaniseResultMarkdown(payment.output)} />
    </section>
  )
}

const TX: Record<string, Key> = {
  deploy: "payment.tx.deploy",
  fund: "payment.tx.fund",
  deliver: "payment.tx.deliver",
  approve: "payment.tx.approve",
  release: "payment.tx.release",
  dispute: "payment.tx.dispute",
  resolve: "payment.tx.resolve",
}

function Proof({ payment }: { payment: Payment }) {
  const { t, lang } = useI18n()
  if (!payment.contract_id) return null
  return (
    <details className="card disclosure payment-proof">
      <summary>{t("payment.proof.title")}</summary>
      <p className="t-small">{t("payment.proof.body")}</p>
      <dl className="market-identity">
        <dt>{t("payment.proof.contract")}</dt>
        <dd>
          <a href={payment.contract_url!} target="_blank" rel="noreferrer">{payment.contract_id} ↗</a>
        </dd>
        <dt>{t("payment.proof.receiver")}</dt>
        <dd>{payment.roles.receiver}</dd>
        <dt>{t("payment.proof.provider")}</dt>
        <dd>{payment.roles.service_provider}</dd>
        <dt>{t("payment.proof.resolver")}</dt>
        <dd>{payment.roles.resolver}</dd>
        {payment.evidence_hash && (
          <>
            <dt>{t("proof.anchor")}</dt>
            <dd>{payment.evidence_hash}</dd>
          </>
        )}
      </dl>
      {payment.transactions.length > 0 && (
        <ul className="payment-txs">
          {payment.transactions.map((tx) => (
            <li key={tx.hash}>
              <a className="market-link" href={tx.url} target="_blank" rel="noreferrer">
                {TX[tx.step] ? t(TX[tx.step]) : tx.step} ↗
              </a>
              <time dateTime={new Date(tx.at * 1000).toISOString()}>{when(tx.at, lang)}</time>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

export function PaymentPanel({
  initial,
  config,
  start = false,
}: {
  initial: Payment
  config: PaymentsConfig
  /** Ask for the signatures right away: the client just pressed "hire". */
  start?: boolean
}) {
  const { t } = useI18n()
  const controls = usePayment(initial, config)
  const { payment, activity, error, hire } = controls
  const story = useStory(payment, config)
  const started = useRef(false)
  useEffect(() => {
    if (!start || started.current) return
    started.current = true
    void hire()
  }, [start, hire])

  return (
    <div className="payment">
      <article className="card payment-main" aria-labelledby={`${payment.id}-title`}>
        <header className="payment-head">
          <div>
            <div className="section-label">{payment.agent}</div>
            <h2 id={`${payment.id}-title`} className="t-h2">{story.title}</h2>
          </div>
          <div className="payment-sum">
            <span className="price">{payment.amount_usdc}<small>USDC</small></span>
            <StatePill payment={payment} />
          </div>
        </header>
        <Track payment={payment} />
        <p className="payment-story">{story.body}</p>
        {payment.dispute?.reason && (
          <blockquote className="payment-note">
            <strong>{t("payment.dispute.reason")}</strong> {payment.dispute.reason}
          </blockquote>
        )}
        {payment.dispute?.note && (
          <blockquote className="payment-note">
            <strong>{t("payment.dispute.note")}</strong> {payment.dispute.note}
          </blockquote>
        )}
        {payment.stale && <p className="t-small">{t("payment.stale")}</p>}
        <Now activity={activity} payment={payment} />
        {error && <PaymentFailure error={error} />}
        <Actions controls={controls} />
        <details className="payment-task">
          <summary>{t("payment.task")}</summary>
          <p className="pay-task">{payment.task}</p>
        </details>
      </article>
      <Delivery payment={payment} />
      <Proof payment={payment} />
    </div>
  )
}
