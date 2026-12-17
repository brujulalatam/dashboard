/**
 * Start a GitHub sign-in bound to this browser.
 *
 * A fresh nonce goes into an httpOnly cookie that only the sign-in routes see,
 * and the same nonce travels to the API with the request. When GitHub sends
 * the person back, /code-review/auth/complete hands the ticket over with this
 * browser's nonce, and the API refuses a ticket started anywhere else. Without
 * it, someone could finish their own sign-in in another person's browser
 * (login CSRF) and have them work inside the attacker's account.
 */

import type { APIRoute } from "astro"
import { apiSignInUrl, newNonce, safeReturnTo, storeNonce } from "@/lib/code-review-session"
import { MARKETPLACE_URL } from "@/lib/env"

export const GET: APIRoute = ({ url, cookies, redirect }) => {
  const returnTo = safeReturnTo(url.searchParams.get("returnTo"))
  const nonce = newNonce()
  storeNonce(cookies, nonce)
  return redirect(apiSignInUrl(MARKETPLACE_URL, returnTo, nonce), 302)
}
