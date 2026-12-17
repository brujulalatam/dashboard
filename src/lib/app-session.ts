/**
 * Who may see the screens behind the login. Server only.
 *
 * Two layers guard those screens, and they do different jobs. The middleware
 * does a cheap existence check on the cookie and knows the URL, so it is what
 * sends someone to `/login?volver=…`. This one verifies the signature
 * properly, and knows the thing the middleware cannot cheaply ask: whether
 * this person ever finished signing up.
 *
 * That third state is why the old flow bounced people. Someone who signed the
 * challenge has a session, but a session is not an account — the profile
 * comes after. Sent to the app they met a screen with no name on it; sent to
 * sign-in they were already signed in. They belong at `/register`, on the
 * step they stopped at.
 *
 * Neither layer is a security boundary. Both are conveniences that keep
 * people out of screens that would not work for them. The boundary is in each
 * resource: the API verifies the same token on `/api/pm` before spending
 * anything, and on its own protected endpoints.
 */

import type { AstroCookies } from "astro"
import { apiInternalUrl } from "@/lib/server-env"
import { SESSION_COOKIE, verifySession } from "@/lib/session"

export type AppGate = { ok: true; address: string } | { ok: false; redirect: string }

/**
 * Has this wallet finished signing up?
 *
 * Asked of the marketplace, which owns the answer — rather than mirrored into
 * a second cookie that could disagree with it.
 *
 * It fails **open**: when the marketplace cannot be reached we render the app
 * rather than pushing someone into sign-up they may have completed months
 * ago. Being wrong in that direction shows a screen with a missing name;
 * being wrong in the other direction tells a registered person they do not
 * exist, and nothing they can do from there will fix it.
 */
export async function hasProfile(token: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetcher(`${apiInternalUrl()}/api/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    })
    if (!res.ok) return true
    const body = (await res.json()) as { registered?: unknown } | null
    return body?.registered !== false
  } catch {
    return true
  }
}

/** The gate of every screen behind the login. */
export async function requireAppSession(cookies: AstroCookies): Promise<AppGate> {
  const token = cookies.get(SESSION_COOKIE)?.value
  const session = verifySession(token)

  if (!session.ok) {
    // `expired` is told apart so the sign-in page can say "your session
    // ended" instead of "sign up" — different sentences for someone who was
    // working a minute ago.
    return { ok: false, redirect: session.reason === "expired" ? "/login?motivo=vencida" : "/login" }
  }

  if (!(await hasProfile(token as string))) {
    return { ok: false, redirect: "/register" }
  }

  return { ok: true, address: session.session.address }
}

/**
 * The session on a public screen, if there is one.
 *
 * Unlike `requireAppSession`, a session without a profile is not sent to
 * /register here. Finishing sign-up is not a condition for looking.
 */
export function optionalAppSession(cookies: AstroCookies): string | null {
  const session = verifySession(cookies.get(SESSION_COOKIE)?.value)
  return session.ok ? session.session.address : null
}
