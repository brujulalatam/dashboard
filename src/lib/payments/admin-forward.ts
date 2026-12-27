/**
 * The admin side of the payments, same-origin. Server only.
 *
 * Deciding a dispute needs the GitHub session, which lives in an httpOnly
 * cookie: this server adds it as the Bearer and hands the API's answer over
 * as it is. The API decides who is an admin.
 */

import type { APIContext } from "astro"
import { bodyOf, crossSite, forward, notJson, refused } from "@/lib/api-forward"
import { isSameOrigin, readToken } from "@/lib/code-review-session"

/** Splitting a payment waits for two or three transactions on Stellar. */
const TIMEOUT_MS = 180_000

export async function forwardAdmin(
  { request, url, cookies }: Pick<APIContext, "request" | "url" | "cookies">,
  path: string,
): Promise<Response> {
  if (!isSameOrigin(request, url)) return crossSite()
  const token = readToken(cookies)
  if (!token) return refused(401, "github_session_required", "Sign in with GitHub")
  if (request.method !== "POST") return forward(path, token, TIMEOUT_MS)
  const body = await bodyOf(request)
  return body === undefined ? notJson() : forward(path, token, TIMEOUT_MS, { method: "POST", body })
}
