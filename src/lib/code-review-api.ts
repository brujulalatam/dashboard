/**
 * The code review part of the API. Server only.
 *
 * Every call is made from this server with the GitHub session token in
 * `Authorization: Bearer …`; the token lives in an httpOnly cookie and never
 * reaches the page. A call that fails throws an `ApiError` with the HTTP
 * status and the API's code, so a page can tell "sign in again" (401) from
 * "not yours" (404) from "the API is down" (0) without parsing messages.
 */

import { API_PATH, ApiError, callApi, type Call, type Page } from "@/lib/api-answer"
import type {
  AccessPerson,
  Language,
  MeResponse,
  ProjectReport,
  ReportFix,
  ReportResponse,
  RepositoryView,
  ReposResponse,
  TicketResponse,
} from "@/lib/code-review-types"

export interface CodeReviewApiOptions {
  /** API origin without the path, e.g. https://api.agentbrujula.com. */
  baseUrl: string
  /** The GitHub session token, for every call but the ticket exchange. */
  token?: string | null
  fetch?: typeof fetch
  /** Per-request timeout. */
  timeoutMs?: number
}

const DEFAULT_TIMEOUT_MS = 20_000
/** The largest pages the API gives. */
const PEOPLE_PER_PAGE = 100
const REPOSITORIES_PER_PAGE = 500

const segment = (value: string | number): string => encodeURIComponent(String(value))
const repository = (owner: string, repo: string): string => `/repositories/${segment(owner)}/${segment(repo)}`

export function createCodeReviewApi(options: CodeReviewApiOptions) {
  const base = `${options.baseUrl.replace(/\/+$/, "")}${API_PATH}`

  const open = <T>(path: string, call: Call = {}): Promise<T> =>
    callApi<T>(`${base}${path}`, { ...call, signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS) }, options.fetch ?? fetch)

  /** A call as the signed-in person; without one there is nothing to ask. */
  async function request<T>(path: string, call: Call = {}): Promise<T> {
    if (!options.token) throw new ApiError(401, "github_session_required")
    return open<T>(path, { ...call, headers: { Authorization: `Bearer ${options.token}` } })
  }

  return {
    /**
     * Exchange the one-time ticket from the GitHub callback for a session.
     * `nonce` is the one this browser got when it started the sign-in; the
     * API refuses a ticket minted for another (400 `ticket_invalid`).
     */
    exchangeTicket: (ticket: string, nonce: string) => open<TicketResponse>("/github-sessions", { method: "POST", body: { ticket, nonce } }),

    /** Revoke the session. */
    logout: () => request<null>("/github-sessions/current", { method: "DELETE" }),

    me: () => request<MeResponse>("/people/me"),

    /** The waitlist and everyone decided on. Admins only: 403 `admin_required` otherwise. */
    people: async (): Promise<AccessPerson[]> => {
      const people: AccessPerson[] = []
      for (;;) {
        const page = await request<Page<AccessPerson>>(`/people?limit=${PEOPLE_PER_PAGE}&offset=${people.length}`)
        people.push(...page.items)
        if (!page.items.length || people.length >= page.total) return people
      }
    },

    decideAccess: (userId: number, status: "approved" | "blocked") =>
      request<AccessPerson>(`/people/${segment(userId)}`, { method: "PATCH", body: { status } }),

    repos: () => request<ReposResponse>(`/repositories?limit=${REPOSITORIES_PER_PAGE}`),

    repository: (owner: string, repo: string) => request<RepositoryView>(repository(owner, repo)),

    reviewPull: (owner: string, repo: string, number: number) =>
      request<unknown>(`${repository(owner, repo)}/pulls/${segment(number)}/reviews`, { method: "POST" }),

    /**
     * Review a branch, writing the report in `language`. One project review
     * runs per repository: while one is queued or running, the API returns
     * that one instead, whatever the branch.
     */
    startProject: (owner: string, repo: string, branch: string, language?: Language) =>
      request<ProjectReport>(`${repository(owner, repo)}/reports`, { method: "POST", body: { branch, ...(language && { language }) } }),

    report: (owner: string, repo: string, id: string) => request<ReportResponse>(`${repository(owner, repo)}/reports/${segment(id)}`),

    /**
     * Send one finding of a finished report to be fixed, or, without
     * `findingId`, every finding not fixed or being fixed yet. With `pick`,
     * the finding is fixed with one of the options Lyzard offered for it, or
     * its prepared change is committed as it is. A finding already being fixed
     * returns that fix. Refusals: 409 `nothing_to_fix`, 409 `report_not_done`,
     * 409 `choice_unavailable`, 404 `finding_not_found`, 403 `repository_read_only`.
     */
    requestFix: (owner: string, repo: string, reportId: string, findingId?: string, pick?: FixPick) =>
      request<ReportFix>(`${repository(owner, repo)}/reports/${segment(reportId)}/fixes`, {
        method: "POST",
        body: findingId ? { findingId, ...pick } : {},
      }),
  }
}

export type CodeReviewApi = ReturnType<typeof createCodeReviewApi>

/**
 * What a person picked for a finding left to them: one of its options, or its prepared change, and
 * the fix whose outcome offered it (the API refuses the pick once a newer outcome replaced it).
 */
export type FixPick = { option: 1 | 2 | 3; fromFix: string } | { apply: true; fromFix: string }
