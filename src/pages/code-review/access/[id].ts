/** Approve or block one person (form post from the access page, admins only: the API checks it). */

import type { APIRoute } from "astro"
import { CodeReviewApiError } from "@/lib/code-review-api"
import { actionFailureTarget, apiFor, verifyAction, withNotice } from "@/lib/code-review-session"

const BACK = "/code-review/access"

export const POST: APIRoute = async (context) => {
  const id = context.params.id ?? ""
  if (!/^[1-9]\d{0,14}$/.test(id)) return context.redirect(withNotice(BACK, "server-error"), 303)

  const action = await verifyAction(context)
  if (!action.ok) {
    const target = action.notice === "session-ended" ? "/code-review" : BACK
    return context.redirect(withNotice(target, action.notice), 303)
  }

  const status = action.form.get("status")
  if (status !== "approved" && status !== "blocked") return context.redirect(withNotice(BACK, "server-error"), 303)

  try {
    await apiFor(action.token).decideAccess(Number(id), status)
    return context.redirect(withNotice(BACK, status === "approved" ? "access-approved" : "access-blocked"), 303)
  } catch (error) {
    if (error instanceof CodeReviewApiError && error.code === "forbidden") return context.redirect(withNotice(BACK, "forbidden"), 303)
    if (error instanceof CodeReviewApiError && error.status === 404) return context.redirect(withNotice(BACK, "server-error"), 303)
    return context.redirect(actionFailureTarget(error, BACK, context.cookies), 303)
  }
}
