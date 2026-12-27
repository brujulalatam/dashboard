/**
 * Hiring one agent on the first escrow contract: search, price, deposit, work
 * and settlement. The API runs it all; the wallet signs the deposit.
 */

import { API_PATH, ApiError, callApi, callInit, readAnswer, refusalOf, type Call } from "@/lib/api-answer"
import { readEvents, type ApiEvent } from "@/lib/api-events"
import { MARKETPLACE_URL } from "@/lib/env"
import { walletAuthFetch } from "@/lib/wallet-auth"

export type { ApiEvent } from "@/lib/api-events"

const url = (path: string) => MARKETPLACE_URL + API_PATH + path
const hireUrl = (taskId: string, action: string) => url(`/hires/${encodeURIComponent(taskId)}/${action}`)

/** `callApi` with the session of the wallet, whose own failures (no wallet, wrong network) keep their text. */
const asWallet = async <T>(address: string, call: Call): Promise<T> => readAnswer<T>(await walletAuthFetch(address, callInit(call)))

export interface Match {
  handle: string
  /** Its account. */
  agent: string
  tier: string
  capabilities: string[]
  rate_xlm: number
  reputation: number
  /** From 0 to 1, by the jobs done before. Null without an opinion. */
  confidence: number | null
}

export const searchAgents = async (capabilities: string[], budgetXlm: number): Promise<Match[]> =>
  (await callApi<{ matches: Match[] }>(url("/listings/search"), { method: "POST", body: { capabilities, budget_xlm: budgetXlm } })).matches

/** What an agent asks for a job. The estimate comes only when the server could make one. */
export interface Quote {
  price: string
  estimated_cost?: string
  budget_ceiling?: string
  rate_breakdown?: { tool: string; rate: string }[]
  network: string
  payTo: string
}

/** Ask the price of a job: hiring without a payment is refused with it. */
export async function quoteHire(agent: string, task: string): Promise<Quote> {
  const refusal = await callApi(url("/hires"), { method: "POST", body: { agent, task } }).then(
    () => new ApiError(503, "not_configured", "The API gave no price"),
    (error: unknown) => error,
  )
  if (refusal instanceof ApiError && refusal.code === "payment_required") return (refusal.data as { quote: Quote }).quote
  throw refusal
}

/** A deposit for the wallet to sign. `task_id` is the id the job will have. */
export interface Deposit {
  unsigned_xdr: string
  task_id: string
  amount_usdc: string
  deadline_unix: number
}

export const prepareDeposit = (agent: string, amountUsdc: string, wallet: string) =>
  callApi<Deposit>(url("/hires/transactions"), { method: "POST", body: { agent, amount_usdc: amountUsdc, wallet } })

export type SettlementStatus = "pending" | "settled" | "refunded" | "expired"

export interface Hire {
  task_id: string
  agent: string
  status: string
  /** What the agent delivered. */
  output: string | null
  escrow_tx: string | null
  deadline_unix: number
  settlement_status: SettlementStatus
}

export const submitDeposit = (signedXdr: string, agent: string, task: string) =>
  asWallet<Hire>(url("/hires/submissions"), { method: "POST", body: { signed_xdr: signedXdr, agent, task } })

const ASK_AGAIN_MS = 3_000
/** How many times in a row the server may not answer: about a minute, enough for it to restart. */
const MOST_MISSES = 20

/** What asking again can get past: the network, or a server that is busy or restarting. */
const passing = (error: unknown) =>
  error instanceof ApiError ? ["unreachable", "too_many_requests"].includes(error.code) : error instanceof TypeError

/** The connection was cut, but the server goes on with the work: ask until it ends, or its time is over. */
async function waitForHire(taskId: string): Promise<void> {
  let misses = 0
  for (;;) {
    const hire = await asWallet<Hire>(url(`/hires/${encodeURIComponent(taskId)}`), {}).catch((error: unknown) => {
      misses += 1
      if (!passing(error) || misses > MOST_MISSES) throw error
      return null
    })
    if (hire) misses = 0
    if (hire?.status === "complete") return
    if (hire?.status === "failed") throw new ApiError(0, "agent_failed", "The agent failed")
    if (hire && Date.now() / 1000 >= hire.deadline_unix) throw new ApiError(0, "agent_timeout", "The agent took too long")
    await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_MS))
  }
}

/** True when the agent finished, false when the stream ended before. */
async function follow(response: Response, onEvent: (event: ApiEvent) => void): Promise<boolean> {
  for await (const event of readEvents(response)) {
    onEvent(event)
    if (event.type === "error") throw new ApiError(0, event.code ?? "internal_error", event.message, event.data)
    if (event.type === "complete") return true
  }
  return false
}

/** Run the agent and follow it until it ends. It fails when the agent does. */
export async function runHire(taskId: string, onEvent: (event: ApiEvent) => void): Promise<void> {
  const response = await walletAuthFetch(hireUrl(taskId, "execute"), callInit({ method: "POST" }))
  if (!response.ok) throw await refusalOf(response)
  const finished = await follow(response, onEvent).catch((error: unknown) => {
    if (error instanceof ApiError) throw error
    return false
  })
  if (!finished) await waitForHire(taskId)
}

export interface HireSettlement extends Hire {
  evidence: { verdict: "passed" | "failed" }
  settlement: { tx: string; cost_usdc: string } | null
  refund: { tx: string | null; status: string } | null
}

/** Check the delivery, then pay the agent or give the money back. */
export const settleHire = (taskId: string) => asWallet<HireSettlement>(hireUrl(taskId, "settlement"), { method: "POST" })

/** What our records say of a job on the first contract. */
export interface PublicHire {
  task_id: string
  agent: string
  status: string
  settlement_status: SettlementStatus
  deadline_unix: number
  created_at: number
  escrow_tx: string
  escrow_tx_url: string
  refund_tx: string | null
}

export const listHires = (limit: number, signal?: AbortSignal) =>
  callApi<{ items: PublicHire[]; total: number }>(url(`/hires?limit=${limit}`), { signal })

/** What the contract says of its money. */
export interface HireEscrow {
  on_chain: boolean
  escrow_status: string | null
  amount_usdc: string | null
  contract_id: string | null
  contract_url: string | null
}

export const readHireEscrow = (taskId: string, signal?: AbortSignal) => callApi<HireEscrow>(hireUrl(taskId, "escrow"), { signal })

export interface WalletStatus {
  has_trustline: boolean
  usdc_balance: string
  /** The transaction that creates the trustline, when it is missing. */
  trustline_xdr: string | null
}

/** Get the wallet ready to pay on the test network. The API allows a few calls an hour. */
export const prepareWallet = (wallet: string) =>
  asWallet<WalletStatus>(url(`/wallets/${encodeURIComponent(wallet)}/preparation`), { method: "POST" })
