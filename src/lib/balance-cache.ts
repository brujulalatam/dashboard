/**
 * The last USDC balance shown for a wallet, kept in this browser.
 *
 * The sidebar reads it through `prepareWallet`, which the API limits to a few
 * calls an hour (it can also mint test USDC). Asking on every screen spent
 * that limit in minutes and left the balance blank; now a screen shows the
 * last balance at once and asks again only when it is older than
 * `BALANCE_TTL_MS`, or after a payment.
 */

import { STELLAR_NETWORK } from "@/lib/env"
import { trustlessWork } from "@/lib/payments/provider"

export const BALANCE_TTL_MS = 20 * 60 * 1000
/** Each provider pays in its own USDC, so each has its own balance. */
const PREFIX = `brujula_balance_${trustlessWork ? "v2" : "v1"}:${STELLAR_NETWORK}:`

export type CachedBalance = { value: string; at: number }

export function readCachedBalance(address: string): CachedBalance | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PREFIX + address) ?? "null")
    if (!parsed || typeof parsed !== "object") return null
    const { value, at } = parsed as { value?: unknown; at?: unknown }
    return typeof value === "string" && typeof at === "number" ? { value, at } : null
  } catch {
    return null
  }
}

export function writeCachedBalance(address: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + address, JSON.stringify({ value, at: Date.now() }))
  } catch {
    // Storage full or blocked: the balance is just asked for again next time.
  }
}

/** Whether the cached balance is recent enough not to ask again. */
export function isFresh(cached: CachedBalance | null, now = Date.now()): boolean {
  return cached !== null && now - cached.at < BALANCE_TTL_MS
}

const CHANGED = "brujula:balance"

/** Hear that the balance has to be asked for again. */
export function onBalanceChange(handler: () => void): () => void {
  window.addEventListener(CHANGED, handler)
  return () => window.removeEventListener(CHANGED, handler)
}

/** Forget it after money moved: this screen and the next ones ask again. */
export function forgetCachedBalance(address: string): void {
  try {
    localStorage.removeItem(PREFIX + address)
  } catch {
    // Nothing to forget.
  }
  window.dispatchEvent(new Event(CHANGED))
}
