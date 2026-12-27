/**
 * The payments API from the browser. The wallet session signs every call but
 * the configuration and the evidence, which are public.
 */

import { API_PATH, ApiError, callApi, callInit, isAbort, readAnswer, refusalOf, type Call, type Page } from "@/lib/api-answer"
import { readEvents } from "@/lib/api-events"
import { MARKETPLACE_URL } from "@/lib/env"
import { walletAuthFetch } from "@/lib/wallet-auth"
import type {
  BuiltTransaction,
  Payment,
  PaymentsConfig,
  PaymentSummary,
  Step,
  WorkEvent,
} from "@/lib/payments/types"

/** A refusal with a code the screens translate (`payment.error.*`). */
export class PaymentError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 0,
  ) {
    super(message)
    this.name = "PaymentError"
  }
}

const base = `${MARKETPLACE_URL}${API_PATH}/payments`
const pathOf = (id: string, rest = "") => `${base}/${encodeURIComponent(id)}${rest}`

/** What `@/lib/wallet` says when the wallet is on the other network: one text to sign in, another to sign. */
export const isWrongNetwork = (message: string) => /wallet is on (mainnet|testnet)|switch your wallet/i.test(message)

/** Any failure as one the screens translate. */
export function paymentFailure(error: unknown): unknown {
  if (error instanceof PaymentError || isAbort(error)) return error
  if (error instanceof ApiError) return new PaymentError(error.status ? error.code : "offline", error.message, error.status)
  const message = error instanceof Error ? error.message : String(error)
  // `fetch` rejects with a TypeError when nothing answered; the rest is the wallet's sign-in.
  return new PaymentError(error instanceof TypeError ? "offline" : isWrongNetwork(message) ? "wrong_network" : "signed_out", message)
}

const fail = (error: unknown): never => {
  throw paymentFailure(error)
}

/** `callApi` for the wallet's session, whose own failures (no wallet, wrong network) keep their text. */
async function call<T>(url: string, init?: Call): Promise<T> {
  const response = await walletAuthFetch(url, callInit(init)).catch(fail)
  return readAnswer<T>(response).catch(fail)
}

/** An answer that is not JSON when it goes well: a file, or the events of the work. */
async function raw(url: string, init?: Call): Promise<Response> {
  const response = await walletAuthFetch(url, callInit(init)).catch(fail)
  return response.ok ? response : fail(await refusalOf(response))
}

export const readConfig = (signal?: AbortSignal) => callApi<PaymentsConfig>(`${base}/config`, { signal }).catch(fail)

export const listPayments = async (signal?: AbortSignal) => (await call<Page<PaymentSummary>>(`${base}?limit=100`, { signal })).items

export const readPayment = (id: string, signal?: AbortSignal) => call<Payment>(pathOf(id), { signal })

export const createPayment = (agent: string, task: string) => call<Payment>(base, { method: "POST", body: { agent, task } })

export const buildStep = (id: string, step: Step, reason?: string) =>
  call<BuiltTransaction>(pathOf(id, "/transactions"), { method: "POST", body: reason === undefined ? { step } : { step, reason } })

export const submitStep = (id: string, signedXdr: string) =>
  call<Payment>(pathOf(id, "/submissions"), { method: "POST", body: { signed_xdr: signedXdr } })

/** The delivery's files, for its client. */
export async function readZip(id: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await raw(pathOf(id, "/package"))
  return new Uint8Array(await response.arrayBuffer())
}

export type EvidenceAnswer = { document: Record<string, unknown>; on_chain_hash: string | null; contract_id: string }

/** Public: no session goes with it. */
export const readPaymentEvidence = (id: string, signal?: AbortSignal) =>
  callApi<EvidenceAnswer>(pathOf(id, "/evidence"), { signal }).catch(fail)

/**
 * Run the agent and follow it. Resolves with the payment as it ended, or null
 * when the stream was cut: the server goes on by itself, so ask again later.
 */
export async function runAgent(
  id: string,
  onEvent: (event: WorkEvent) => void,
  signal?: AbortSignal,
): Promise<Payment | null> {
  const response = await raw(pathOf(id, "/execute"), { method: "POST", signal })
  return follow(response, onEvent).catch((error: unknown) => {
    if (isAbort(error)) throw error
    return null
  })
}

async function follow(response: Response, onEvent: (event: WorkEvent) => void): Promise<Payment | null> {
  for await (const event of readEvents<WorkEvent>(response)) {
    if (event.type === "complete") return event.data
    // The payment itself says what became of it.
    if (event.type === "error") return null
    onEvent(event)
  }
  return null
}
