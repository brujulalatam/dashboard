/**
 * The access token of the session in this browser, renewed first when it
 * needs it. The page calls this before asking the wallet for a signature: a
 * new tab, a page left open past the hour, or a token the API refused, all
 * go on with the session the cookies already hold.
 *
 * The access token is handed to the page because the page sends it to the
 * API as its Bearer anyway (`@/lib/wallet-auth`); the refresh token never
 * leaves the cookie. Same-origin POST only.
 */

import type { APIRoute } from "astro"
import { answered, crossSite, refused } from "@/lib/api-forward"
import { isSameOrigin } from "@/lib/code-review-session"
import { renewSession } from "@/lib/session-renewal"

export const POST: APIRoute = async ({ request, url, cookies }) => {
  if (!isSameOrigin(request, url)) return crossSite()
  const renewal = await renewSession(cookies)
  switch (renewal.status) {
    case "fresh":
    case "renewed":
      return answered(
        {
          address: renewal.session.address,
          token: renewal.token,
          expires_in: Math.max(0, Math.floor(renewal.session.expiresAt - Date.now() / 1000)),
        },
        "The session",
      )
    case "busy":
      return refused(409, "refresh_token_in_use", "Another request just renewed this session")
    case "unavailable":
      return refused(503, "unreachable", "The API did not answer")
    case "signed-out":
      return refused(401, "wallet_session_required", "Sign in with your wallet")
  }
}
