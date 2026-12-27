/**
 * Who may open the screens that run agents. Server only.
 *
 * One sign-in and one waitlist for all of them: GitHub, the same session code
 * review uses. A wallet says who pays, not who may spend the team's budget, so
 * screens that charge also need one, and it is linked to the approved person
 * here because this server is the only place that holds both sessions. The API
 * checks all of it again (403) on every call that costs something.
 */

import type { AstroCookies } from "astro"
import { ApiError, callInit } from "@/lib/api-answer"
import { internalApi } from "@/lib/api-forward"
import { apiFor, clearToken, readToken } from "@/lib/code-review-session"
import { requireAppSession } from "@/lib/app-session"
import { SESSION_COOKIE } from "@/lib/session"

/** Why a screen stays closed: `signed-out` of GitHub, on the waitlist, refused, or the API did not answer. */
export type ClosedReason = "signed-out" | "pending" | "blocked" | "unavailable"

export type AccessGate = { ok: true } | { ok: false; reason: ClosedReason }

export type PayingGate =
  | { ok: true; address: string }
  | { ok: false; reason: ClosedReason }
  | { ok: false; redirect: string }

const LINK_TIMEOUT_MS = 5_000

/** The person signed in with GitHub is approved. */
export async function requireAccess(cookies: AstroCookies): Promise<AccessGate> {
  const token = readToken(cookies)
  if (!token) return { ok: false, reason: "signed-out" }
  const me = await apiFor(token).me().catch((error: unknown) => {
    if (error instanceof ApiError) return error
    throw error
  })
  if (!(me instanceof ApiError)) return me.access.status === "approved" ? { ok: true } : { ok: false, reason: me.access.status }
  if (!me.unauthorized) return { ok: false, reason: "unavailable" }
  clearToken(cookies)
  return { ok: false, reason: "signed-out" }
}

/** Approved, and with a wallet to pay from, which is now linked to them. */
export async function requirePayingAccess(cookies: AstroCookies, url: URL): Promise<PayingGate> {
  const access = await requireAccess(cookies)
  if (!access.ok) return access
  const wallet = await requireAppSession(cookies)
  if (!wallet.ok) {
    const target = new URL(wallet.redirect, url)
    target.searchParams.set("returnTo", `${url.pathname}${url.search}`)
    return { ok: false, redirect: `${target.pathname}${target.search}` }
  }
  return (await linkWallet(cookies, wallet.address)) ? wallet : { ok: false, reason: "unavailable" }
}

async function linkWallet(cookies: AstroCookies, address: string): Promise<boolean> {
  const response = await fetch(
    internalApi(`/wallets/${address}`),
    callInit({
      method: "PUT",
      headers: { Authorization: `Bearer ${readToken(cookies)}` },
      body: { wallet_token: cookies.get(SESSION_COOKIE)?.value },
      signal: AbortSignal.timeout(LINK_TIMEOUT_MS),
    }),
  ).catch(() => null)
  await response?.body?.cancel().catch(() => undefined)
  return response?.ok ?? false
}
