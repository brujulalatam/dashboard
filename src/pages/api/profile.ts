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
 * browser just asks same-origin. Same shape as `/api/pm`: the credential
 * never reaches the page, and there is no CORS in the way.
 */

import type { APIRoute, AstroCookies } from "astro"
import { apiInternalUrl } from "@/lib/server-env"
import { SESSION_COOKIE, verifySession } from "@/lib/session"
import { renewSession } from "@/lib/session-renewal"

/** The session, renewed when it needs it, or the response to send instead. */
async function requireSession(cookies: AstroCookies): Promise<{ token: string } | { error: Response }> {
  const renewal = await renewSession(cookies)
  if (renewal.status === "fresh" || renewal.status === "renewed") return { token: renewal.token }
  const result = verifySession(cookies.get(SESSION_COOKIE)?.value)
  const reason = result.ok ? "no_session" : result.reason
  // A renewal another request is doing, or an API that did not answer, is not a signed-out person.
  const transient = reason !== "no_secret" && (renewal.status === "busy" || renewal.status === "unavailable")
  const status = reason === "no_secret" ? 500 : transient ? (renewal.status === "busy" ? 409 : 503) : 401
  return {
    error: Response.json(
      { error: "necesitás una sesión", reason: transient ? renewal.status : reason },
      { status },
    ),
  }
}

async function forward(token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`${apiInternalUrl()}/api/profile`, {
    ...init,
    headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}` },
    cache: "no-store",
  })
  const body: unknown = await res.json().catch(() => null)
  return Response.json(body ?? {}, { status: res.status })
}

export const GET: APIRoute = async ({ cookies }) => {
  const session = await requireSession(cookies)
  if ("error" in session) return session.error
  try {
    return await forward(session.token)
  } catch (err) {
    return Response.json(
      { error: `no se pudo leer el perfil: ${err instanceof Error ? err.message : String(err)}` },
      { status: 502 },
    )
  }
}

export const POST: APIRoute = async ({ request, cookies }) => {
  const session = await requireSession(cookies)
  if ("error" in session) return session.error

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: "el cuerpo no es JSON" }, { status: 400 })
  }

  try {
    return await forward(session.token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  } catch (err) {
    return Response.json(
      { error: `no se pudo guardar el perfil: ${err instanceof Error ? err.message : String(err)}` },
      { status: 502 },
    )
  }
}
