/**
 * The payments API from the browser. The wallet session signs every call but
 * the configuration and the evidence, which are public.
 */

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

const base = `${MARKETPLACE_URL}/api/payments`
const pathOf = (id: string, rest = "") => `${base}/${encodeURIComponent(id)}${rest}`

/** `{"detail": {code, message}}` for payment errors, `{"detail": "text"}` for the rest of the API. */
export async function refusal(response: Response): Promise<PaymentError> {
  const body = (await response.json().catch(() => null)) as { detail?: unknown } | null
  const detail = body?.detail as { code?: unknown; message?: unknown } | string | undefined
  if (detail && typeof detail === "object" && typeof detail.code === "string") {
    return new PaymentError(detail.code, String(detail.message ?? detail.code), response.status)
  }
  const message = typeof detail === "string" ? detail : `HTTP ${response.status}`
  const code =
    response.status === 401 ? "signed_out"
    : response.status === 403 ? "not_approved"
    : response.status === 404 ? "not_found"
    : response.status === 429 ? "rate_limited"
    : "server"
  return new PaymentError(code, message, response.status)
}

async function answer(response: Response): Promise<Response> {
  if (!response.ok) throw await refusal(response)
  return response
}

/** What `@/lib/wallet` says when the wallet is on the other network: one text to sign in, another to sign. */
export const isWrongNetwork = (message: string) => /wallet is on (mainnet|testnet)|switch your wallet/i.test(message)

/** The network failed, not the API. */
function offline(error: unknown): never {
  if (error instanceof PaymentError) throw error
  if (error instanceof DOMException && error.name === "AbortError") throw error
  const message = error instanceof Error ? error.message : String(error)
  // `fetch` rejects with a TypeError when nothing answered; the rest is the wallet's sign-in.
  throw new PaymentError(error instanceof TypeError ? "offline" : isWrongNetwork(message) ? "wrong_network" : "signed_out", message)
}

async function call<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set("Content-Type", "application/json")
  const response = await walletAuthFetch(url, { cache: "no-store", ...init, headers }).catch(offline)
  return (await (await answer(response)).json()) as T
}

const post = <T>(url: string, body: object, signal?: AbortSignal) =>
  call<T>(url, { method: "POST", body: JSON.stringify(body), signal })

export async function readConfig(signal?: AbortSignal): Promise<PaymentsConfig> {
  const response = await fetch(`${base}/config`, { cache: "no-store", signal }).catch(offline)
  return (await (await answer(response)).json()) as PaymentsConfig
}

export const listPayments = async (signal?: AbortSignal) =>
  (await call<{ payments: PaymentSummary[] }>(`${base}?limit=100`, { signal })).payments

export const readPayment = (id: string, signal?: AbortSignal) => call<Payment>(pathOf(id), { signal })

export const createPayment = (agent: string, task: string) => post<Payment>(base, { agent, task })

export const buildStep = (id: string, step: Step, reason?: string) =>
  post<BuiltTransaction>(pathOf(id, "/transactions"), reason === undefined ? { step } : { step, reason })

export const submitStep = (id: string, signedXdr: string) =>
  post<Payment>(pathOf(id, "/submit"), { signed_xdr: signedXdr })

/** The delivery's files, for its client. */
export async function readZip(id: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await walletAuthFetch(pathOf(id, "/zip"), { cache: "no-store" }).catch(offline)
  return new Uint8Array(await (await answer(response)).arrayBuffer())
}

export type EvidenceAnswer = { document: Record<string, unknown>; on_chain_hash: string | null; contract_id: string }

export async function readPaymentEvidence(id: string, signal?: AbortSignal): Promise<EvidenceAnswer> {
  const response = await fetch(pathOf(id, "/evidence"), { cache: "no-store", credentials: "omit", signal }).catch(offline)
  return (await (await answer(response)).json()) as EvidenceAnswer
}

/**
 * Run the agent and follow it. Resolves with the payment as it ended, or null
 * when the stream was cut: the server goes on by itself, so ask again later.
 */
export async function runAgent(
  id: string,
  onEvent: (event: WorkEvent) => void,
  signal?: AbortSignal,
): Promise<Payment | null> {
  const response = await walletAuthFetch(pathOf(id, "/execute"), { method: "POST", signal }).catch(offline)
  const { body } = await answer(response)
  if (!body) return null
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return null
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        if (!line.startsWith("data: ")) continue
        const event = JSON.parse(line.slice(6)) as WorkEvent
        if (event.type === "complete") return event.data
        onEvent(event)
      }
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error
    return null
  }
}
