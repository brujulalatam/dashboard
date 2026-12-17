/** Sign out of GitHub here: revoke the session on the API, then drop the cookie. */

import type { APIRoute } from "astro"
import { apiFor, clearToken, readToken, verifyAction, withNotice } from "@/lib/code-review-session"

export const POST: APIRoute = async (context) => {
  if (!readToken(context.cookies)) return context.redirect("/code-review", 303)

  const action = await verifyAction(context)
  if (!action.ok) return context.redirect(withNotice("/code-review", action.notice), 303)

  try {
    await apiFor(action.token).logout()
  } catch {
    // Revoked already, expired, or the API is down: the cookie goes either
    // way, and without it this browser holds nothing that opens a session.
  }
  clearToken(context.cookies)
  return context.redirect(withNotice("/code-review", "signed-out"), 303)
}
