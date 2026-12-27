/**
 * The planner's door, same-origin. Server only.
 *
 * The plan itself is made by the API (`/api/v2/plans`): it checks that the
 * GitHub account is approved, limits the plans per person and adds mcp-meta's
 * key. These routes exist because the browser cannot read its own session —
 * the token is in an httpOnly cookie — so it posts here and the server passes
 * the body on with the token, and hands the API's answer over as it is.
 *
 * The one check kept here is the cheapest: no cookie, no request to the API.
 */

import type { APIContext } from "astro"
import { bodyOf, crossSite, forward, notJson, refused } from "@/lib/api-forward"
import { isSameOrigin, readToken } from "@/lib/code-review-session"

/**
 * A plan is one long generation (about ninety seconds on a free model, with
 * one retry in the pod), and the API waits up to 300 s for it. Cutting this
 * short produces the worst failure mode: the work completes and the page
 * says it failed.
 */
const TIMEOUT_MS = 310_000

export async function forwardPlan({ request, url, cookies }: Pick<APIContext, "request" | "url" | "cookies">, path: string): Promise<Response> {
  if (!isSameOrigin(request, url)) return crossSite()
  const token = readToken(cookies)
  if (!token) return refused(401, "github_session_required", "Sign in with GitHub")
  const body = await bodyOf(request)
  return body === undefined ? notJson() : forward(path, token, TIMEOUT_MS, { method: "POST", body })
}
