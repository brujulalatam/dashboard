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
 *   - `/api/pm` and `/api/profile` can read it on the server and forward it.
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
import { clearSession, renewSession, revokeSession, storeSession } from "@/lib/session-renewal"

/** Store a verified token and its refresh token. The browser calls this once per sign-in. */
export const POST: APIRoute = async ({ request, cookies }) => {
  let body: { token?: unknown; refresh_token?: unknown }
  try {
    body = (await request.json()) as { token?: unknown; refresh_token?: unknown }
  } catch {
    return Response.json({ error: "el cuerpo no es JSON" }, { status: 400 })
  }

  const token = typeof body?.token === "string" ? body.token : ""
  const refreshToken = typeof body?.refresh_token === "string" && body.refresh_token ? body.refresh_token : undefined
  const result = storeSession(cookies, token, refreshToken)

  if (!result.ok) {
    // The reason is named rather than flattened: "no_secret" is a
    // misconfigured server and "bad_signature" is a forged token, and
    // answering both with "unauthorized" hides an outage as an attack.
    const status = result.reason === "no_secret" ? 500 : 401
    return Response.json({ error: result.reason }, { status })
  }
  return Response.json({ address: result.session.address })
}

/** Who is signed in, if anyone, renewing the session when it needs it. */
export const GET: APIRoute = async ({ cookies }) => {
  const renewal = await renewSession(cookies)
  if (renewal.status === "fresh" || renewal.status === "renewed") return Response.json({ address: renewal.session.address })
  return Response.json({ address: null, reason: renewal.status === "signed-out" ? "no_session" : renewal.status })
}

/** Sign out: the API revokes the session, so its refresh token renews nothing. */
export const DELETE: APIRoute = async ({ cookies }) => {
  await revokeSession(cookies)
  clearSession(cookies, true)
  return Response.json({ ok: true })
}
