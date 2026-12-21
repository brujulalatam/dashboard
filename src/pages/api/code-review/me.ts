/**
 * Who is signed in with GitHub, and the CSRF token their action forms carry
 * (an HMAC of the session token: it proves the form came from this site, and
 * it is meant to be in the page).
 */

import type { APIRoute } from "astro"
import { codeReviewJson } from "@/lib/code-review-json"
import { csrfToken } from "@/lib/code-review-session"

export const GET: APIRoute = (context) =>
  codeReviewJson(context, async (api, token) => ({ user: await api.me(), csrf: csrfToken(token) }))
