/** Ask Lyzard to review one pull request now (form post from the repository page). */

import type { APIRoute } from "astro"
import { actionFailureTarget, apiFor, repoParams, repoPath, verifyAction, withNotice } from "@/lib/code-review-session"

export const POST: APIRoute = async (context) => {
  const names = repoParams(context.params)
  const number = context.params.number ?? ""
  if (!names || !/^\d{1,9}$/.test(number)) return context.redirect(withNotice("/code-review", "not-found"), 303)
  const back = repoPath(names.owner, names.repo)

  const action = await verifyAction(context)
  if (!action.ok) {
    const target = action.notice === "session-ended" ? "/code-review" : back
    return context.redirect(withNotice(target, action.notice), 303)
  }

  try {
    await apiFor(action.token).reviewPull(names.owner, names.repo, Number(number))
    return context.redirect(withNotice(back, "review-started"), 303)
  } catch (error) {
    return context.redirect(actionFailureTarget(error, back, context.cookies), 303)
  }
}
