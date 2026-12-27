/**
 * The session cookie.
 *
 * The browser already gets a JWT from the marketplace when someone signs the
 * wallet challenge (`@/lib/wallet-auth`), and keeps it in `sessionStorage`
 * so it can send `Authorization: Bearer …` to the API on its own origin.
 * That works for the API and is useless to this server: another origin's
 * `sessionStorage` is not something a page here can read.
 *
 * So the same token is handed here once, and stored as an httpOnly cookie:
 *
 *   - `/api/profile` can read it on the server and forward it.
 *   - The protected pages can check for a session before rendering.
 *   - Page scripts cannot read it, so an XSS cannot carry it off — which is
 *     the one thing `sessionStorage` cannot offer.
 *
 * The token is verified before it is stored. Accepting whatever the browser
 * posted would make the cookie a self-service pass.
 *
 * The sign-in's refresh token comes along and goes in a cookie of its own,
 * which keeps the session alive past the access token's hour without the
 * wallet (`@/lib/session-renewal`).
 */

import type { APIRoute } from "astro"
import { answered, bodyOf, notJson, refused } from "@/lib/api-forward"
import { clearSession, renewSession, revokeSession, storeSession } from "@/lib/session-renewal"

/** Store a verified token and its refresh token. The browser calls this once per sign-in. */
export const POST: APIRoute = async ({ request, cookies }) => {
  const body = (await bodyOf(request)) as { token?: unknown; refresh_token?: unknown } | null | undefined
  if (body === undefined) return notJson()

  const token = typeof body?.token === "string" ? body.token : ""
  const refreshToken = typeof body?.refresh_token === "string" && body.refresh_token ? body.refresh_token : undefined
  const result = storeSession(cookies, token, refreshToken)

  if (!result.ok) {
    // The reason is named rather than flattened: "no_secret" is a
    // misconfigured server and "bad_signature" is a forged token, and
    // answering both with "unauthorized" hides an outage as an attack.
    return result.reason === "no_secret"
      ? refused(503, "not_configured", "This server has no session secret", { reason: result.reason })
      : refused(401, "wallet_session_invalid", "The wallet session is not valid", { reason: result.reason })
  }
  return answered({ address: result.session.address }, "Signed in")
}

/** Who is signed in, if anyone, renewing the session when it needs it. */
export const GET: APIRoute = async ({ cookies }) => {
  const renewal = await renewSession(cookies)
  const address = "session" in renewal ? renewal.session.address : null
  return answered({ address }, address ? "Signed in" : "Nobody is signed in")
}

/** Sign out: the API revokes the session, so its refresh token renews nothing. */
export const DELETE: APIRoute = async ({ cookies }) => {
  await revokeSession(cookies)
  clearSession(cookies, true)
  return answered(null, "Signed out")
}
