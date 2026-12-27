/** Disputes, through our own server: it holds the GitHub session that proves who is an admin. */

import { callApi, type Call, type Page } from "@/lib/api-answer"
import { paymentFailure } from "@/lib/payments/api"
import type { Payment } from "@/lib/payments/types"

const ask = <T>(path: string, call: Call) =>
  callApi<T>(`/api/disputes${path}`, call).catch((error: unknown) => {
    throw paymentFailure(error)
  })

export const listDisputes = async (signal?: AbortSignal) => (await ask<Page<Payment>>("", { signal })).items

/** `clientAmount` goes back to the client; the rest is the agent's. */
export const decideDispute = (id: string, clientAmount: string, note: string) =>
  ask<Payment>(`/${encodeURIComponent(id)}/decision`, { method: "POST", body: { client_amount_usdc: clientAmount, note } })
