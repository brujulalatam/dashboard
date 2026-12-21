/**
 * Send findings of a finished report to be fixed (form post from the report
 * page): one finding when the form names it, otherwise every finding not
 * fixed or being fixed yet. For one finding left to a person, `option` (1–3)
 * fixes it the way that option says, and `apply` commits the change Lyzard
 * prepared for it. Lyzard opens a pull request with the fixes.
 */

import type { APIRoute } from "astro"
import { CodeReviewApiError, type FixPick } from "@/lib/code-review-api"
import { actionFailureTarget, apiFor, repoParams, repoPath, verifyAction, withNotice } from "@/lib/code-review-session"

const ID = /^[A-Za-z0-9._-]{1,100}$/

export const POST: APIRoute = async (context) => {
  const names = repoParams(context.params)
  const id = context.params.id ?? ""
  if (!names || !ID.test(id)) return context.redirect(withNotice("/code-review", "not-found"), 303)
  const back = `${repoPath(names.owner, names.repo)}/reports/${encodeURIComponent(id)}`

  const action = await verifyAction(context)
  if (!action.ok) {
    const target = action.notice === "session-ended" ? "/code-review" : back
    return context.redirect(withNotice(target, action.notice), 303)
  }

  const findingId = action.form.get("findingId")?.trim() || undefined
  if (findingId !== undefined && !ID.test(findingId)) return context.redirect(withNotice(back, "fix-unavailable"), 303)
  const option = action.form.get("option")?.trim() || undefined
  const apply = action.form.get("apply")?.trim() || undefined
  let pick: FixPick | undefined
  if (option !== undefined || apply !== undefined) {
    // A pick belongs to one finding, and is either an option or the prepared change.
    if (findingId === undefined || (option !== undefined && apply !== undefined)) return context.redirect(withNotice(back, "fix-unavailable"), 303)
    if (option !== undefined) {
      if (option !== "1" && option !== "2" && option !== "3") return context.redirect(withNotice(back, "fix-unavailable"), 303)
      pick = { option: Number(option) as 1 | 2 | 3 }
    } else {
      if (apply !== "1") return context.redirect(withNotice(back, "fix-unavailable"), 303)
      pick = { apply: true }
    }
  }
  // Back to the finding that was sent, so the page opens where the person was.
  const anchor = findingId ? `#finding-${encodeURIComponent(findingId)}` : "#fixes"

  try {
    await apiFor(action.token).requestFix(names.owner, names.repo, id, findingId, pick)
    return context.redirect(`${withNotice(back, "fix-started")}${anchor}`, 303)
  } catch (error) {
    if (error instanceof CodeReviewApiError && error.code === "nothing-to-fix") {
      return context.redirect(withNotice(back, "nothing-to-fix"), 303)
    }
    if (error instanceof CodeReviewApiError && (error.code === "unknown-finding" || error.code === "report-not-done" || error.code === "choice-unavailable")) {
      return context.redirect(withNotice(back, "fix-unavailable"), 303)
    }
    return context.redirect(actionFailureTarget(error, back, context.cookies), 303)
  }
}
