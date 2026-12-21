/** One repository: pull requests with Lyzard's status, branches and project reports. */

import type { APIRoute } from "astro"
import { codeReviewJson, jsonError } from "@/lib/code-review-json"
import { repoParams } from "@/lib/code-review-session"

export const GET: APIRoute = (context) => {
  const names = repoParams(context.params)
  if (!names) return jsonError(404, "not-found")
  return codeReviewJson(context, (api) => api.repository(names.owner, names.repo))
}
