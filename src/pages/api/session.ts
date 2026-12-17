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
 */

import type { APIRoute } from "astro"
import { isProduction } from "@/lib/server-env"
import { SESSION_COOKIE, verifySession } from "@/lib/session"

/** Store a verified token. The browser calls this once per sign-in. */
export const POST: APIRoute = async ({ request, cookies }) => {
  let body: { token?: unknown }
  try {
    body = (await request.json()) as { token?: unknown }
  } catch {
    return Response.json({ error: "el cuerpo no es JSON" }, { status: 400 })
  }

  const token = typeof body?.token === "string" ? body.token : ""
  const result = verifySession(token)

  if (!result.ok) {
    // The reason is named rather than flattened: "no_secret" is a
    // misconfigured server and "bad_signature" is a forged token, and
    // answering both with "unauthorized" hides an outage as an attack.
    const status = result.reason === "no_secret" ? 500 : 401
    return Response.json({ error: result.reason }, { status })
  }

  cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    // Only over TLS in production; in local development there is none.
    secure: isProduction(),
    path: "/",
    // Expire with the token rather than on a round number, so the cookie and
    // the thing inside it never disagree about whether there is a session.
    expires: new Date(result.session.expiresAt * 1000),
  })
  return Response.json({ address: result.session.address })
}

/** Who is signed in, if anyone. Used by the client to render the account. */
export const GET: APIRoute = ({ cookies }) => {
  const result = verifySession(cookies.get(SESSION_COOKIE)?.value)
  if (!result.ok) {
    return Response.json({ address: null, reason: result.reason }, { status: 200 })
  }
  return Response.json({ address: result.session.address })
}

/** Sign out. */
export const DELETE: APIRoute = ({ cookies }) => {
  cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction(),
    path: "/",
    maxAge: 0,
  })
  return Response.json({ ok: true })
}
