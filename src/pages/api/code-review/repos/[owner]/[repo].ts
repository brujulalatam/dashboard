/** One repository: pull requests with Lyzard's status, branches and project reports. */

import type { APIRoute } from "astro"
import { codeReviewJson, repositoryNotFound } from "@/lib/code-review-json"
import { repoParams } from "@/lib/code-review-session"

export const GET: APIRoute = (context) => {
  const names = repoParams(context.params)
  if (!names) return repositoryNotFound()
  return codeReviewJson(context, (api) => api.repository(names.owner, names.repo))
}
