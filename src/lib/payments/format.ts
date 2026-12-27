/** How payments read on screen, in both languages. */

import type { Lang } from "@/lib/i18n"
import type { Key } from "@/lib/i18n"
import { displayPrice } from "@/lib/registry"
import { toUnits } from "@/lib/payments/amounts"
import type { PaymentError } from "@/lib/payments/api"
import type { PaymentSummary } from "@/lib/payments/types"

const locale = (lang: Lang) => (lang === "es" ? "es-AR" : "en-US")

/** A Unix time in seconds, as the reader's day and hour. */
export function when(seconds: number, lang: Lang): string {
  return new Intl.DateTimeFormat(locale(lang), { dateStyle: "medium", timeStyle: "short" }).format(seconds * 1000)
}

/** 3600 → "1 hora", 86400 → "24 horas", 900 → "15 minutos". */
export function duration(seconds: number, lang: Lang): string {
  const hours = seconds >= 3600
  return new Intl.NumberFormat(locale(lang), {
    style: "unit",
    unit: hours ? "hour" : "minute",
    unitDisplay: "long",
    maximumFractionDigits: 1,
  }).format(seconds / (hours ? 3600 : 60))
}

/** 30 → "0,3 %". */
export function feeLabel(bps: number, lang: Lang): string {
  return new Intl.NumberFormat(locale(lang), { style: "percent", maximumFractionDigits: 2 }).format(bps / 10_000)
}

/** What arrives once Trustless Work takes its fee. */
export function afterFee(usdc: string, bps: number): string {
  const units = toUnits(usdc)
  return displayPrice(String(units - (units * BigInt(bps)) / 10_000n))
}

type Tone = "" | "status-Released" | "status-Disputed"

/** The words and the colour of a payment's state. */
export function stateOf(payment: PaymentSummary): { key: Key; tone: Tone } {
  switch (payment.status) {
    case "draft":
    case "deployed": return { key: "payment.state.unpaid", tone: "" }
    case "funded":
      return payment.work === "failed"
        ? { key: "payment.state.returning", tone: "status-Disputed" }
        : { key: "payment.state.working", tone: "" }
    case "delivered": return { key: "payment.state.review", tone: "" }
    case "approved": return { key: "payment.state.approved", tone: "" }
    case "released": return { key: "payment.state.paid", tone: "status-Released" }
    case "disputed":
      return payment.dispute?.kind === "quality"
        ? { key: "payment.state.disputed", tone: "status-Disputed" }
        : { key: "payment.state.returning", tone: "status-Disputed" }
    case "resolved":
      if (payment.outcome === "refunded") return { key: "payment.state.refunded", tone: "status-Released" }
      if (payment.outcome === "split") return { key: "payment.state.split", tone: "status-Released" }
      return { key: "payment.state.paid", tone: "status-Released" }
  }
}

const ERRORS: Record<string, Key> = {
  agent_cannot_receive: "payment.error.agent_unavailable",
  agent_unavailable: "payment.error.agent_unavailable",
  busy: "payment.error.busy",
  cancelled: "payment.error.cancelled",
  deadline_passed: "payment.error.deadline_passed",
  insufficient_usdc: "payment.error.insufficient_usdc",
  invalid_task: "payment.error.invalid_task",
  no_test_usdc: "payment.error.no_test_usdc",
  not_approved: "payment.error.not_approved",
  not_configured: "payment.error.not_configured",
  not_found: "payment.error.not_found",
  offline: "payment.error.offline",
  price_changed: "payment.error.price_changed",
  provider_error: "payment.error.provider_error",
  rate_limited: "payment.error.rate_limited",
  signed_out: "payment.error.signed_out",
  terms_changed: "payment.error.unexpected_transaction",
  transaction_failed: "payment.error.transaction_failed",
  transaction_refused: "payment.error.transaction_failed",
  unconfirmed: "payment.error.unconfirmed",
  unexpected_transaction: "payment.error.unexpected_transaction",
  wallet_has_role: "payment.error.wallet_has_role",
  wrong_network: "payment.error.wrong_network",
  wrong_state: "payment.error.wrong_state",
  wrong_wallet: "payment.error.wrong_wallet",
}

/** The sentence for a failure, and the raw words when we have no sentence for it. */
export function errorText(error: PaymentError): { key: Key; detail: string | null } {
  const key = ERRORS[error.code]
  return key ? { key, detail: null } : { key: "payment.error.server", detail: error.message }
}
