/**
 * Keeping a session alive without the wallet. Server only.
 *
 * A sign-in gives two tokens: the access token (an hour, in `SESSION_COOKIE`,
 * also cached by the browser as its Bearer for the API) and a refresh token
 * (until the session's maximum age, 7 days by default, only ever in
 * `REFRESH_COOKIE`). When the access token is missing or close to its end,
 * the refresh token buys a new pair from the API (`POST /api/auth/refresh`).
 *
 * The middleware does this on every page load, so moving between screens, or
 * coming back after a break, never asks for the wallet again; the session
 * routes and the proxies do it too, for pages that stay open for hours.
 *
 * Each refresh token works once. Two requests renewing the same one at the
 * same moment get a 409 for the second: it goes on with the access token it
 * has, and the browser keeps the cookies of the first. A refresh token used
 * again later was copied, and the API ends the whole session.
 */

import type { AstroCookies } from "astro"
import { apiInternalUrl, isProduction } from "@/lib/server-env"
import {
  REFRESH_COOKIE,
  SESSION_COOKIE,
  type Session,
  type SessionResult,
  verifyRefreshToken,
  verifySession,
} from "@/lib/session"

/** Renew the access token when less than this is left. */
export const RENEW_BEFORE_SECONDS = 10 * 60
const API_TIMEOUT_MS = 4_000

export type Renewal =
  /** The access token in the cookie, valid (`renewed`: just bought). */
  | { status: "fresh" | "renewed"; token: string; session: Session }
  /** No session to renew: never signed in, signed out, or past its maximum age. */
  | { status: "signed-out" }
  /** Another request renewed it a moment ago; its cookies are on their way to the browser. */
  | { status: "busy" }
  /** The API did not answer. */
  | { status: "unavailable" }

function cookieOptions(expiresAt: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    // Only over TLS in production; in local development there is none.
    secure: isProduction(),
    path: "/",
    // Expire with the token, so the cookie and the thing inside it never
    // disagree about whether there is a session.
    expires: new Date(expiresAt * 1000),
  }
}

/**
 * Store a verified access token and, when given, the refresh token of the
 * same wallet. Nothing is stored when either is refused: accepting whatever
 * the browser posted would make the cookie a self-service pass.
 */
export function storeSession(cookies: AstroCookies, token: string, refreshToken?: string): SessionResult {
  const access = verifySession(token)
  if (!access.ok) return access
  if (refreshToken !== undefined) {
    const refresh = verifyRefreshToken(refreshToken)
    if (!refresh.ok) return refresh
    if (refresh.session.address !== access.session.address) return { ok: false, reason: "malformed" }
    cookies.set(REFRESH_COOKIE, refreshToken, cookieOptions(refresh.session.expiresAt))
  } else if (cookies.get(REFRESH_COOKIE)?.value !== undefined) {
    // A token stored on its own starts a session without renewal; a leftover refresh token belongs to an earlier one.
    cookies.set(REFRESH_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: isProduction(), path: "/", maxAge: 0 })
  }
  cookies.set(SESSION_COOKIE, token, cookieOptions(access.session.expiresAt))
  return access
}

/**
 * Forget the session in this browser (the API is told separately, on sign-out).
 * Only the cookies the request carried, unless `always` (sign-out answers with
 * both deletions whatever it was sent).
 */
export function clearSession(cookies: AstroCookies, always = false): void {
  for (const name of [SESSION_COOKIE, REFRESH_COOKIE]) {
    if (!always && cookies.get(name)?.value === undefined) continue
    cookies.set(name, "", { httpOnly: true, sameSite: "lax", secure: isProduction(), path: "/", maxAge: 0 })
  }
}

/**
 * The access token to use for this request, renewed first when it is missing
 * or has less than `RENEW_BEFORE_SECONDS` left and there is a refresh token.
 * Never throws.
 */
export async function renewSession(cookies: AstroCookies): Promise<Renewal> {
  const token = cookies.get(SESSION_COOKIE)?.value
  const access = verifySession(token)
  const now = Date.now() / 1000
  const current: Renewal | null = access.ok && token ? { status: "fresh", token, session: access.session } : null
  if (current && access.ok && access.session.expiresAt - now > RENEW_BEFORE_SECONDS) return current

  const refreshToken = cookies.get(REFRESH_COOKIE)?.value
  if (!refreshToken) return current ?? { status: "signed-out" }
  const refresh = verifyRefreshToken(refreshToken)
  if (!refresh.ok) {
    if (refresh.reason === "no_secret") return current ?? { status: "unavailable" }
    // Forged, malformed or past the session's maximum age: it renews nothing.
    cookies.set(REFRESH_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: isProduction(), path: "/", maxAge: 0 })
    return current ?? { status: "signed-out" }
  }

  let response: Response
  try {
    response = await fetch(`${apiInternalUrl()}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: "no-store",
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
  } catch {
    return current ?? { status: "unavailable" }
  }
  if (!response.ok) await response.body?.cancel().catch(() => undefined)
  if (response.status === 409) return current ?? { status: "busy" }
  if (response.status === 401 || response.status === 403) {
    // Signed out elsewhere, past its age, or copied and revoked: the session is over.
    clearSession(cookies)
    return { status: "signed-out" }
  }
  if (!response.ok) return current ?? { status: "unavailable" }

  const body = (await response.json().catch(() => null)) as { token?: unknown; refresh_token?: unknown } | null
  const next = typeof body?.token === "string" ? body.token : ""
  const nextRefresh = typeof body?.refresh_token === "string" ? body.refresh_token : ""
  const stored = next && nextRefresh ? storeSession(cookies, next, nextRefresh) : null
  if (!stored?.ok) {
    // The API already spent the old refresh token: sending it again would look like a copy and end the session.
    cookies.set(REFRESH_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: isProduction(), path: "/", maxAge: 0 })
    return current ?? { status: "signed-out" }
  }
  return { status: "renewed", token: next, session: stored.session }
}

/** Tell the API the session ended, so its refresh token no longer renews. Best effort. */
export async function revokeSession(cookies: AstroCookies): Promise<void> {
  const refreshToken = cookies.get(REFRESH_COOKIE)?.value
  const token = cookies.get(SESSION_COOKIE)?.value
  if (!refreshToken && !token) return
  try {
    const response = await fetch(`${apiInternalUrl()}/api/auth/logout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(!refreshToken && token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(refreshToken ? { refresh_token: refreshToken } : {}),
      cache: "no-store",
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
    await response.body?.cancel().catch(() => undefined)
  } catch {
    // Signing out here still clears the cookies; the refresh token then dies with its age.
  }
}

/**
 * Whether a request is a page load: the moment to renew, once, before the
 * page's own checks. Fetches from the page renew through the session routes
 * and the proxies instead, so a burst of parallel calls does not race.
 */
export function isPageLoad(request: Request, pathname: string): boolean {
  if (request.method !== "GET") return false
  if (pathname.startsWith("/api/") || pathname.startsWith("/_")) return false
  if (/\.[a-z0-9]+$/i.test(pathname)) return false
  const dest = request.headers.get("sec-fetch-dest")
  if (dest) return dest === "document"
  return (request.headers.get("accept") ?? "").includes("text/html")
}
