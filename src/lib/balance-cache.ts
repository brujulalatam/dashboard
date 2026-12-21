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

export const BALANCE_TTL_MS = 20 * 60 * 1000
const PREFIX = `brujula_balance_v1:${STELLAR_NETWORK}:`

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

/** Forget it, so the next screen asks again (after a payment changes it). */
export function forgetCachedBalance(address: string): void {
  try {
    localStorage.removeItem(PREFIX + address)
  } catch {
    // Nothing to forget.
  }
}
