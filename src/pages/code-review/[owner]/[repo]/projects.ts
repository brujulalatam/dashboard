/**
 * Start a project review of one branch (form post from the repository page),
 * written in the language the dashboard is shown in. One project review runs
 * per repository: when one is already under way the API returns it instead.
 */

import type { APIRoute } from "astro"
import { actionFailureTarget, apiFor, repoParams, repoPath, verifyAction, withNotice } from "@/lib/code-review-session"
import { requestLang } from "@/lib/page"

export const POST: APIRoute = async (context) => {
  const names = repoParams(context.params)
  if (!names) return context.redirect(withNotice("/code-review", "not-found"), 303)
  const back = repoPath(names.owner, names.repo)

  const action = await verifyAction(context)
  if (!action.ok) {
    const target = action.notice === "session-ended" ? "/code-review" : back
    return context.redirect(withNotice(target, action.notice), 303)
  }

  const branch = action.form.get("branch")?.trim() ?? ""
  if (!branch || branch.length > 255) return context.redirect(withNotice(back, "invalid-branch"), 303)

  try {
    const started = await apiFor(action.token).startProject(names.owner, names.repo, branch, requestLang(context.cookies))
    const report = `${back}/reports/${encodeURIComponent(started.reportId)}`
    // A review of this repository was already running: the API returned that one.
    return context.redirect(started.status === "running" ? withNotice(report, "project-running") : report, 303)
  } catch (error) {
    return context.redirect(actionFailureTarget(error, back, context.cookies), 303)
  }
}
