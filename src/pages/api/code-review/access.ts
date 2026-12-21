/** The waitlist, for admins; the API refuses everyone else. */

import type { APIRoute } from "astro"
import { codeReviewJson } from "@/lib/code-review-json"

export const GET: APIRoute = (context) => codeReviewJson(context, (api) => api.access())
