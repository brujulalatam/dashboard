/**
 * The code review API client (Contract B). Server only.
 *
 * Every call is made from this server with the code review session token in
 * `Authorization: Bearer …`; the token lives in an httpOnly cookie and never
 * reaches the page. Failures are one error type carrying the HTTP status and
 * the API's `{ "error": "<code>" }`, so a page can tell "sign in again" (401)
 * from "not yours" (404) from "the API is down" without parsing messages.
 */

import type {
  AccessPerson,
  Language,
  MeResponse,
  ReportFix,
  ReportResponse,
  RepositoryView,
  ReposResponse,
  StartProjectResponse,
  TicketResponse,
} from "@/lib/code-review-types"

/** A failed call: the HTTP status (0 when the API could not be reached) and the API's code. */
export class CodeReviewApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message?: string) {
    super(message ?? `code review API answered ${status} (${code})`)
    this.name = "CodeReviewApiError"
    this.status = status
    this.code = code
  }

  /** The session is missing, expired or revoked: sign in with GitHub again. */
  get unauthorized(): boolean {
    return this.status === 401
  }
}

export interface CodeReviewApiOptions {
  /** API origin without the path, e.g. https://api.agentbrujula.com. */
  baseUrl: string
  /** The code review session token, for every call but the ticket exchange. */
  token?: string | null
  fetch?: typeof fetch
  /** Per-request timeout. */
  timeoutMs?: number
}

const PREFIX = "/v1/code-review"
const DEFAULT_TIMEOUT_MS = 20_000

const segment = (value: string | number): string => encodeURIComponent(String(value))

function errorCode(status: number, body: unknown): string {
  if (body && typeof body === "object" && "error" in body) {
    const code = (body as { error: unknown }).error
    if (typeof code === "string" && code) return code
  }
  if (status === 401) return "unauthorized"
  if (status === 403) return "forbidden"
  if (status === 404) return "not-found"
  if (status === 429) return "rate-limited"
  if (status === 502) return "github-unavailable"
  if (status === 503) return "not-configured"
  return "server-error"
}

export function createCodeReviewApi(options: CodeReviewApiOptions) {
  const base = `${options.baseUrl.replace(/\/+$/, "")}${PREFIX}`
  const doFetch = options.fetch ?? fetch
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS

  async function request<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    { auth = true }: { auth?: boolean } = {},
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" }
    if (body !== undefined) headers["Content-Type"] = "application/json"
    if (auth) {
      if (!options.token) throw new CodeReviewApiError(401, "unauthorized", "no code review session")
      headers.Authorization = `Bearer ${options.token}`
    }

    let response: Response
    try {
      response = await doFetch(`${base}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error) {
      throw new CodeReviewApiError(
        0,
        "unreachable",
        `code review API unreachable: ${error instanceof Error ? error.message : String(error)}`,
      )
    }

    const text = await response.text()
    let parsed: unknown = null
    if (text) {
      try {
        parsed = JSON.parse(text)
      } catch {
        parsed = null
      }
    }
    if (!response.ok) throw new CodeReviewApiError(response.status, errorCode(response.status, parsed))
    return parsed as T
  }

  return {
    /**
     * Exchange the one-time ticket from the GitHub callback for a session.
     * `nonce` is the one this browser got when it started the sign-in; the
     * API refuses a ticket minted for another (400 `invalid-nonce`).
     */
    exchangeTicket: (ticket: string, nonce: string) =>
      request<TicketResponse>("POST", "/auth/ticket", { ticket, nonce }, { auth: false }),

    /** Revoke the session (204, no body). */
    logout: () => request<null>("POST", "/auth/logout"),

    me: () => request<MeResponse>("GET", "/me"),

    /** The waitlist and everyone decided on. Admins only: 403 `forbidden` otherwise. */
    access: () => request<{ people: AccessPerson[] }>("GET", "/access"),

    decideAccess: (userId: number, status: "approved" | "blocked") =>
      request<{ status: "approved" | "blocked" }>("POST", `/access/${segment(userId)}`, { status }),

    repos: () => request<ReposResponse>("GET", "/repos"),

    repository: (owner: string, repo: string) =>
      request<RepositoryView>("GET", `/repos/${segment(owner)}/${segment(repo)}`),

    reviewPull: (owner: string, repo: string, number: number) =>
      request<{ status: "queued" }>("POST", `/repos/${segment(owner)}/${segment(repo)}/pulls/${segment(number)}/review`),

    /**
     * Review a branch, writing the report in `language`. One project review
     * runs per repository: while one is queued or running, the API returns
     * that one instead, whatever the branch.
     */
    startProject: (owner: string, repo: string, branch: string, language?: Language) =>
      request<StartProjectResponse>(
        "POST",
        `/repos/${segment(owner)}/${segment(repo)}/projects`,
        language ? { branch, language } : { branch },
      ),

    report: (owner: string, repo: string, id: string) =>
      request<ReportResponse>("GET", `/repos/${segment(owner)}/${segment(repo)}/reports/${segment(id)}`),

    /**
     * Send one finding of a finished report to be fixed, or, without
     * `findingId`, every finding not fixed or being fixed yet. With `pick`,
     * the finding is fixed with one of the options Lyzard offered for it, or
     * its prepared change is committed as it is. A finding already being fixed
     * returns that fix. Refusals: 409 `nothing-to-fix`, 409 `report-not-done`,
     * 409 `choice-unavailable`, 404 `unknown-finding`, 403 `no-write`.
     */
    requestFix: (owner: string, repo: string, reportId: string, findingId?: string, pick?: FixPick) =>
      request<{ fix: ReportFix }>(
        "POST",
        `/repos/${segment(owner)}/${segment(repo)}/reports/${segment(reportId)}/fixes`,
        findingId ? { findingId, ...(pick ?? {}) } : {},
      ),
  }
}

export type CodeReviewApi = ReturnType<typeof createCodeReviewApi>

/**
 * What a person picked for a finding left to them: one of its options, or its prepared change, and
 * the fix whose outcome offered it (the API refuses the pick once a newer outcome replaced it).
 */
export type FixPick = { option: 1 | 2 | 3; fromFix: string } | { apply: true; fromFix: string }
