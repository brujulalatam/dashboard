/**
 * The profile, proxied through this server so the cookie is enough.
 *
 * Before this, the browser read the profile straight from the marketplace
 * with `Authorization: Bearer …`, taking the token from `sessionStorage`.
 * That works until the tab is closed — `sessionStorage` dies with it, while
 * the session cookie lives for an hour. Someone coming back inside that hour
 * had a perfectly valid session and was asked to sign again to find out
 * their own name.
 *
 * Worse, the failure was silent in the wrong direction: unable to read the
 * profile, the app concluded "no account" and offered sign-up to someone who
 * already had one.
 *
 * So the token comes from the httpOnly cookie, on the server, and the
 * browser just asks same-origin: the credential never reaches the page, and
 * there is no CORS in the way.
 */

import type { APIRoute, AstroCookies } from "astro"
import { bodyOf, forward, notJson, refused } from "@/lib/api-forward"
import { renewSession, type Renewal } from "@/lib/session-renewal"
import { SESSION_COOKIE, verifySession } from "@/lib/session"

const PATH = "/profiles/me"
const TIMEOUT_MS = 15_000

/** Why there is no token to forward: a renewal that did not happen is not a signed-out person. */
function withoutSession(renewal: Renewal, cookies: AstroCookies): Response {
  const session = verifySession(cookies.get(SESSION_COOKIE)?.value)
  if (!session.ok && session.reason === "no_secret") return refused(503, "not_configured", "This server has no session secret")
  if (renewal.status === "busy") return refused(409, "refresh_token_in_use", "Another request just renewed this session")
  if (renewal.status === "unavailable") return refused(503, "unreachable", "The API did not answer")
  return refused(401, "wallet_session_required", "Sign in with your wallet")
}

export const GET: APIRoute = async ({ cookies }) => {
  const renewal = await renewSession(cookies)
  return "token" in renewal ? forward(PATH, renewal.token, TIMEOUT_MS) : withoutSession(renewal, cookies)
}

export const PUT: APIRoute = async ({ request, cookies }) => {
  const renewal = await renewSession(cookies)
  if (!("token" in renewal)) return withoutSession(renewal, cookies)
  const body = await bodyOf(request)
  return body === undefined ? notJson() : forward(PATH, renewal.token, TIMEOUT_MS, { method: "PUT", body })
}
