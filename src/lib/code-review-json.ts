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
import { ApiError } from "@/lib/api-answer"
import { answered, crossSite, refused } from "@/lib/api-forward"
import type { CodeReviewApi } from "@/lib/code-review-api"
import { apiFor, clearToken, readToken } from "@/lib/code-review-session"

const signInAgain = () => refused(401, "github_session_required", "Sign in with GitHub")

export const repositoryNotFound = () => refused(404, "repository_not_found", "GitHub has no repository with this name")
export const reportNotFound = () => refused(404, "report_not_found", "There is no report with this id")

/**
 * Answer with what `call` reads from the API for this session. A dead
 * session drops the cookie (401); other API refusals keep their status and
 * code, and an API that does not answer is a 502 `unreachable`.
 */
export async function codeReviewJson<T>(
  context: Pick<APIContext, "cookies" | "request">,
  call: (api: CodeReviewApi, token: string) => Promise<T>,
): Promise<Response> {
  // Data for our own pages only: a cross-site request gets nothing, cookie or not.
  if (context.request.headers.get("sec-fetch-site") === "cross-site") return crossSite()
  const token = readToken(context.cookies)
  if (!token) return signInAgain()
  return call(apiFor(token), token).then(answered, (error: unknown) => {
    if (!(error instanceof ApiError)) return refused(500, "internal_error", "Something failed on our side")
    if (!error.unauthorized) return refused(error.status || 502, error.code, error.message, error.data)
    clearToken(context.cookies)
    return signInAgain()
  })
}
