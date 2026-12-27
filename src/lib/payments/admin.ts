/** Disputes, through our own server: it holds the GitHub session that proves who is an admin. */

import { PaymentError, refusal } from "@/lib/payments/api"
import type { Payment } from "@/lib/payments/types"

async function ask<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/payments${path}`, { cache: "no-store", ...init })
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error
    throw new PaymentError("offline", String(error))
  }
  if (!response.ok) throw await refusal(response)
  return (await response.json()) as T
}

export const listDisputes = async (signal?: AbortSignal) =>
  (await ask<{ payments: Payment[] }>("/disputes", { signal })).payments

/** `clientAmount` goes back to the client; the rest is the agent's. */
export const decideDispute = (id: string, clientAmount: string, note: string) =>
  ask<Payment>(`/${encodeURIComponent(id)}/decision`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_amount_usdc: clientAmount, note }),
  })
