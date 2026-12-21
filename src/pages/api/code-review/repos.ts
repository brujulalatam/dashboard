/** The repositories where Lyzard is installed and this person has access. */

import type { APIRoute } from "astro"
import { codeReviewJson } from "@/lib/code-review-json"

export const GET: APIRoute = (context) => codeReviewJson(context, (api) => api.repos())
