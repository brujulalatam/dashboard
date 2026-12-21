/**
 * The code review data, read from the browser through our own JSON routes
 * (`/api/code-review/*`, which add the httpOnly session on the server).
 *
 * Screens start every request they need at once (`Promise.all`) and render a
 * skeleton until they answer.
 */

import { noticeForError, type Notice } from "@/lib/code-review-paths"
import type { AccessPerson, MeResponse, ReportResponse, RepositoryView, ReposResponse } from "@/lib/code-review-types"

export class CodeReviewLoadError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`code review data answered ${status} (${code})`)
    this.name = "CodeReviewLoadError"
  }

  /** The GitHub session ended: sign in again. */
  get unauthorized(): boolean {
    return this.status === 401
  }

  /** Signed in, but still on the waitlist or blocked. */
  get notApproved(): boolean {
    return this.code === "not-approved"
  }

  /** Not installed there, or nothing this person can open. */
  get notFound(): boolean {
    return this.status === 404 || this.status === 403
  }
}

const segment = (value: string): string => encodeURIComponent(value)

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/code-review${path}`, { headers: { Accept: "application/json" }, cache: "no-store", signal })
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error
    throw new CodeReviewLoadError(0, "unreachable")
  }
  const body = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    const code = body && typeof body === "object" && typeof (body as { error?: unknown }).error === "string" ? (body as { error: string }).error : "server-error"
    throw new CodeReviewLoadError(response.status, code)
  }
  return body as T
}

export const codeReviewData = {
  me: (signal?: AbortSignal) => get<MeResponse & { csrf: string | null }>("/me", signal),
  access: (signal?: AbortSignal) => get<{ people: AccessPerson[] }>("/access", signal),
  repos: (signal?: AbortSignal) => get<ReposResponse>("/repos", signal),
  repository: (owner: string, repo: string, signal?: AbortSignal) =>
    get<RepositoryView>(`/repos/${segment(owner)}/${segment(repo)}`, signal),
  report: (owner: string, repo: string, id: string, signal?: AbortSignal) =>
    get<ReportResponse>(`/repos/${segment(owner)}/${segment(repo)}/reports/${segment(id)}`, signal),
}

/** The notice above a screen that could not load, when the failure has something specific to say. */
export function loadNotice(error: unknown): Notice | null {
  if (!(error instanceof CodeReviewLoadError)) return null
  const notice = noticeForError(error.status, error.code)
  return notice === "github-unavailable" || notice === "not-configured" || notice === "rate-limited" ? notice : null
}
