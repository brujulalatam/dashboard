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
import { isSameOrigin } from "@/lib/code-review-session"
import { renewSession } from "@/lib/session-renewal"

export const POST: APIRoute = async ({ request, url, cookies }) => {
  if (!isSameOrigin(request, url)) return Response.json({ error: "forbidden" }, { status: 403 })
  const renewal = await renewSession(cookies)
  switch (renewal.status) {
    case "fresh":
    case "renewed":
      return Response.json(
        {
          address: renewal.session.address,
          token: renewal.token,
          expires_in: Math.max(0, Math.floor(renewal.session.expiresAt - Date.now() / 1000)),
        },
        { headers: { "Cache-Control": "no-store" } },
      )
    case "busy":
      return Response.json({ address: null, reason: "busy" }, { status: 409 })
    case "unavailable":
      return Response.json({ address: null, reason: "unavailable" }, { status: 503 })
    case "signed-out":
      return Response.json({ address: null, reason: "no_session" }, { status: 401 })
  }
}
