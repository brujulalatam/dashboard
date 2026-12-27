/** The payments of the API (`/api/v2/payments`), as it answers them: `docs/TRUSTLESS_WORK.md` in the backend. */

export type PaymentStatus =
  | "draft"
  | "deployed"
  | "funded"
  | "delivered"
  | "approved"
  | "released"
  | "disputed"
  | "resolved"

/** What the client's wallet signs. */
export type Step = "deploy" | "fund" | "approve" | "release" | "dispute"

export type DisputeKind = "agent_failed" | "deadline" | "review_elapsed" | "quality"

export type PaymentsConfig = {
  enabled: boolean
  network: string
  network_passphrase: string
  rpc_url: string | null
  usdc_issuer: string
  usdc_contract: string
  platform: string | null
  resolver: string | null
  wasm_hashes: string[]
  fee_bps: number
  delivery_seconds: number
  review_seconds: number
  release_after_review: boolean
  agents: string[]
}

export type PaymentSummary = {
  id: string
  agent: string
  client: string
  task: string
  amount_usdc: string
  status: PaymentStatus
  work: "waiting" | "running" | "delivered" | "failed"
  outcome: "paid" | "refunded" | "split" | null
  contract_id: string | null
  contract_url: string | null
  /** Unix seconds, like every date here. */
  created_at: number
  funded_at: number | null
  deadline: number | null
  delivered_at: number | null
  review_ends_at: number | null
  closed_at: number | null
  dispute: { kind: DisputeKind; reason: string; note: string; opened_at: number } | null
  client_amount_usdc: string | null
  roles: { service_provider: string; receiver: string; resolver: string; platform: string }
}

export type Payment = PaymentSummary & {
  output: string | null
  evidence_hash: string | null
  transactions: { step: string; hash: string; at: number; url: string }[]
  /** The ledger could not be read: this is the last known state. */
  stale?: boolean
}

export type BuiltTransaction = {
  step: Step
  unsigned_xdr: string
  hash: string
  source: string
  contract_id: string | null
  network_passphrase: string
}

export type WorkStage = "working" | "recording" | "returning"

export type WorkEvent =
  | { type: "log"; message: string; data?: { stage?: WorkStage } }
  | { type: "complete"; message: string; data: Payment }
  | { type: "error"; message: string; code: string }

export const CLOSED: ReadonlySet<PaymentStatus> = new Set<PaymentStatus>(["released", "resolved"])
