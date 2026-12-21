/** A project report, its Stellar record check and its fixes. */

import type { APIRoute } from "astro"
import { codeReviewJson, jsonError } from "@/lib/code-review-json"
import { repoParams } from "@/lib/code-review-session"

const REPORT_ID = /^[A-Za-z0-9._-]{1,100}$/

export const GET: APIRoute = (context) => {
  const names = repoParams(context.params)
  const id = context.params.id ?? ""
  if (!names || !REPORT_ID.test(id)) return jsonError(404, "not-found")
  return codeReviewJson(context, (api) => api.report(names.owner, names.repo, id))
}
