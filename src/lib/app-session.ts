/** A verified wallet session is sufficient. Profiles are optional. */
import type { AstroCookies } from "astro"
import { SESSION_COOKIE, verifySession } from "@/lib/session"

export type AppGate = { ok: true; address: string } | { ok: false; redirect: string }

export async function requireAppSession(cookies: AstroCookies): Promise<AppGate> {
  const token = cookies.get(SESSION_COOKIE)?.value
  const session = verifySession(token)

  if (!session.ok) {
    // `expired` is told apart so the sign-in page can say "your session
    // ended" instead of "sign up" — different sentences for someone who was
    // working a minute ago.
    return { ok: false, redirect: session.reason === "expired" ? "/login?motivo=vencida" : "/login" }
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
