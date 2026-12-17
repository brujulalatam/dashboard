/**
 * Back from GitHub: trade the one-time ticket for a session.
 *
 * The API finished the OAuth dance and sent the browser here with a ticket
 * valid once, for a minute. This server exchanges it together with the nonce
 * this browser got from /code-review/auth/start (server to server, so the
 * session token never appears in a URL or a page), keeps the token in an
 * httpOnly cookie until it expires, and sends the person where they were
 * going — a local path only. The nonce cookie is cleared whatever happens;
 * without it there is no sign-in.
 */

import type { APIRoute } from "astro"
import { CodeReviewApiError } from "@/lib/code-review-api"
import { apiFor, safeReturnTo, storeToken, takeNonce, withNotice } from "@/lib/code-review-session"

const FAILED = withNotice("/code-review", "sign-in-failed")

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  const nonce = takeNonce(cookies)
  const ticket = url.searchParams.get("ticket")?.trim() ?? ""
  const returnTo = safeReturnTo(url.searchParams.get("returnTo"))
  if (!nonce || !ticket || ticket.length > 512) return redirect(FAILED, 303)

  try {
    const session = await apiFor(null).exchangeTicket(ticket, nonce)
    const expiresAt = new Date(session?.expiresAt ?? "")
    if (typeof session?.token !== "string" || !session.token || Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
      return redirect(FAILED, 303)
    }
    storeToken(cookies, session.token, expiresAt)
    return redirect(returnTo, 303)
  } catch (error) {
    // 400 invalid-ticket / invalid-nonce, an expired ticket, the API down:
    // all of them are a sign-in that did not happen.
    if (!(error instanceof CodeReviewApiError)) throw error
    return redirect(FAILED, 303)
  }
}
