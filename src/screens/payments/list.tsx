/** The client's payments, and one of them open with `?payment=<id>`. */

import { Link } from "@/components/link"
import { EmptyState, ErrorState, Loading } from "@/components/ui/states"
import { useI18n } from "@/lib/i18n"
import { useSearchParams } from "@/lib/navigation"
import { listPayments, PaymentError, readConfig, readPayment } from "@/lib/payments/api"
import { errorText, when } from "@/lib/payments/format"
import type { PaymentSummary } from "@/lib/payments/types"
import { paymentHref } from "@/lib/payments/use-payment"
import { PaymentPanel, StatePill } from "@/screens/payments/payment-panel"
import { useLoad } from "@/screens/code-review/use-load"

function LoadFailure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useI18n()
  const failure = errorText(error instanceof PaymentError ? error : new PaymentError("offline", ""))
  return <ErrorState title={t("payment.load.title")} hint={t(failure.key)} detail={failure.detail} onRetry={onRetry} />
}

function One({ id }: { id: string }) {
  const { state, reload } = useLoad(async (signal) => {
    const [payment, config] = await Promise.all([readPayment(id, signal), readConfig(signal)])
    return { payment, config }
  })
  if (state.status === "loading") return <Loading />
  if (state.status === "error") return <LoadFailure error={state.error} onRetry={reload} />
  return <PaymentPanel initial={state.data.payment} config={state.data.config} />
}

function Row({ payment }: { payment: PaymentSummary }) {
  const { lang } = useI18n()
  return (
    <li>
      <Link className="card payment-row" href={paymentHref(payment.id)}>
        <span className="payment-row-text">
          <strong>{payment.agent}</strong>
          <span className="t-small">{payment.task}</span>
        </span>
        <time className="t-small" dateTime={new Date(payment.created_at * 1000).toISOString()}>
          {when(payment.created_at, lang)}
        </time>
        <span className="price">{payment.amount_usdc}<small>USDC</small></span>
        <StatePill payment={payment} />
      </Link>
    </li>
  )
}

function All() {
  const { t } = useI18n()
  const { state, reload } = useLoad(listPayments)
  if (state.status === "loading") return <Loading />
  if (state.status === "error") return <LoadFailure error={state.error} onRetry={reload} />
  if (!state.data.length) {
    return (
      <EmptyState title={t("payment.empty.title")} hint={t("payment.empty.hint")}>
        <Link className="btn-primary btn-sm btn-inline" href="/hire">{t("nav.hire")}</Link>
      </EmptyState>
    )
  }
  return (
    <ul className="payment-list">
      {state.data.map((payment) => <Row key={payment.id} payment={payment} />)}
    </ul>
  )
}

export default function Payments() {
  const { t } = useI18n()
  const id = useSearchParams().get("payment")
  return (
    <div className="page">
      <section className="workspace-banner is-dark">
        <div className="section-label">{t("nav.escrows")}</div>
        <h1 className="t-hero">{t("payment.list.title")}</h1>
        <p className="t-intro">{t("payment.list.intro")}</p>
      </section>
      {id ? (
        <>
          <One key={id} id={id} />
          <Link className="market-link" href="/escrows">← {t("payment.list.back")}</Link>
        </>
      ) : (
        <All />
      )}
    </div>
  )
}
