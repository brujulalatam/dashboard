/**
 * The code review data the screens load from the browser, as JSON. Server only.
 *
 * The screens fetch it in parallel (`@/lib/code-review-client`) instead of the
 * server rendering everything before the first byte: the page shows its
 * skeleton at once, and each request is visible in the browser's network tab.
 * The GitHub session token stays in its httpOnly cookie; these routes add it
 * on the way to the API, so page scripts never see it.
 */

import type { APIContext } from "astro"
import { CodeReviewApiError, type CodeReviewApi } from "@/lib/code-review-api"
import { apiFor, clearToken, readToken } from "@/lib/code-review-session"

const NO_STORE = { "Cache-Control": "no-store" }

export function jsonError(status: number, code: string): Response {
  return Response.json({ error: code }, { status, headers: NO_STORE })
}

/**
 * Answer with what `call` reads from the API for this session. A dead
 * session drops the cookie (401 `unauthorized`); other API refusals keep
 * their status and code, and an unreachable API is a 502.
 */
export async function codeReviewJson<T>(
  context: Pick<APIContext, "cookies" | "request">,
  call: (api: CodeReviewApi, token: string) => Promise<T>,
): Promise<Response> {
  // Data for our own pages only: a cross-site request gets nothing, cookie or not.
  if (context.request.headers.get("sec-fetch-site") === "cross-site") return jsonError(403, "forbidden")
  const token = readToken(context.cookies)
  if (!token) return jsonError(401, "unauthorized")
  try {
    return Response.json(await call(apiFor(token), token), { headers: NO_STORE })
  } catch (error) {
    if (!(error instanceof CodeReviewApiError)) return jsonError(500, "server-error")
    if (error.unauthorized) {
      clearToken(context.cookies)
      return jsonError(401, "unauthorized")
    }
    return error.status === 0 ? jsonError(502, "unreachable") : jsonError(error.status, error.code)
  }
}
