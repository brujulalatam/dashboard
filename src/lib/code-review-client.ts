/**
 * The code review data, read from the browser through our own JSON routes
 * (`/api/code-review/*`, which add the httpOnly session on the server).
 *
 * Screens start every request they need at once (`Promise.all`) and render a
 * skeleton until they answer. What fails is an `ApiError`.
 */

import { ApiError, callApi } from "@/lib/api-answer"
import { noticeForError, type Notice } from "@/lib/code-review-paths"
import type { AccessPerson, MeResponse, ReportResponse, RepositoryView, ReposResponse } from "@/lib/code-review-types"

const segment = (value: string): string => encodeURIComponent(value)
const get = <T>(path: string, signal?: AbortSignal) => callApi<T>(`/api/code-review${path}`, { signal })

export const codeReviewData = {
  me: (signal?: AbortSignal) => get<MeResponse & { csrf: string | null }>("/me", signal),
  people: (signal?: AbortSignal) => get<AccessPerson[]>("/people", signal),
  repos: (signal?: AbortSignal) => get<ReposResponse>("/repos", signal),
  repository: (owner: string, repo: string, signal?: AbortSignal) =>
    get<RepositoryView>(`/repos/${segment(owner)}/${segment(repo)}`, signal),
  report: (owner: string, repo: string, id: string, signal?: AbortSignal) =>
    get<ReportResponse>(`/repos/${segment(owner)}/${segment(repo)}/reports/${segment(id)}`, signal),
}

/** Signed in, but still on the waitlist or blocked. */
export const isNotApproved = (error: ApiError): boolean => noticeForError(error.status, error.code) === "not-approved"

/** Not installed there, or nothing this person can open. */
export const isNotFound = (error: ApiError): boolean => error.status === 404 || error.status === 403

/** The notice above a screen that could not load, when the failure has something specific to say. */
export function loadNotice(error: unknown): Notice | null {
  if (!(error instanceof ApiError)) return null
  const notice = noticeForError(error.status, error.code)
  return notice === "github-unavailable" || notice === "not-configured" || notice === "rate-limited" ? notice : null
}
