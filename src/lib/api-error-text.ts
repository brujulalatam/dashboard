/** What a refusal of the API says on screen, in both languages. The API's own sentence is English, for developers. */

import { ApiError } from "@/lib/api-answer"
import type { Key } from "@/lib/i18n"

const TEXTS: Record<string, Key> = {
  agent_failed: "api.error.agent_failed",
  agent_not_found: "api.error.agent_not_found",
  agent_timeout: "api.error.agent_timeout",
  already_started: "api.error.already_started",
  body_too_large: "api.error.body_too_large",
  database_unavailable: "api.error.unreachable",
  escrow_not_on_chain: "api.error.escrow_not_on_chain",
  github_session_required: "api.error.github_session",
  invalid_input: "api.error.invalid_input",
  mint_cooldown: "api.error.too_many_requests",
  network_unavailable: "api.error.network_unavailable",
  not_configured: "api.error.not_configured",
  person_blocked: "api.error.not_approved",
  person_not_approved: "api.error.not_approved",
  plan_limit_reached: "api.error.plan_limit",
  session_closed: "api.error.wallet_session",
  session_expired: "api.error.wallet_session",
  too_many_requests: "api.error.too_many_requests",
  transaction_failed: "api.error.transaction_failed",
  transaction_not_built: "api.error.transaction_not_built",
  transaction_not_sent: "api.error.transaction_failed",
  unreachable: "api.error.unreachable",
  wallet_mismatch: "api.error.wallet_mismatch",
  wallet_not_approved: "api.error.not_approved",
  wallet_session_expired: "api.error.wallet_session",
  wallet_session_invalid: "api.error.wallet_session",
  wallet_session_required: "api.error.wallet_session",
}

/** The sentence for any failure. What did not come from the API (the wallet, the browser) keeps its own words. */
export function errorText(error: unknown, t: (key: Key, values?: Record<string, string | number>) => string): string {
  if (!(error instanceof ApiError)) return error instanceof Error ? error.message : String(error)
  const key = TEXTS[error.code]
  return key ? t(key) : t("api.error.other", { code: error.code })
}
