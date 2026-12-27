/**
 * The code review paths, notices and names that both the server and the
 * browser need: no secrets and no Node APIs here, so the screens can import
 * them. `@/lib/code-review-session` re-exports them for server code.
 */

export function hasUnsafeChars(text: string): boolean {
  for (const char of text) {
    const code = char.charCodeAt(0)
    if (char === "\\" || code <= 0x1f || code === 0x7f) return true
  }
  return false
}

/**
 * Only local paths, with Lyzard's rules: `//evil.example` and
 * `/\evil.example` would leave the site, and the check runs on the
 * normalized path too, because dot segments collapse into a
 * protocol-relative URL (`/.//evil.example`, `/a/..//evil.example`).
 */
export function safeReturnTo(path: string | null | undefined, fallback = "/code-review"): string {
  if (!path || path.length > 300 || !path.startsWith("/") || hasUnsafeChars(path)) return fallback
  let resolved: URL
  try {
    resolved = new URL(path, "http://dashboard.invalid")
  } catch {
    return fallback
  }
  if (resolved.origin !== "http://dashboard.invalid") return fallback
  const local = `${resolved.pathname}${resolved.search}${resolved.hash}`
  if (!local.startsWith("/") || local.startsWith("//") || hasUnsafeChars(local)) return fallback
  return local
}

/**
 * Notices shown after an action or a failure. The URL carries the key,
 * never free text, and only these keys are shown.
 */
export const NOTICES = [
  "review-started",
  "fix-started",
  "nothing-to-fix",
  "fix-unavailable",
  "project-running",
  "no-write",
  "not-approved",
  "installation-not-approved",
  "access-approved",
  "access-blocked",
  "signed-out",
  "sign-in-failed",
  "session-ended",
  "not-found",
  "rate-limited",
  "invalid-branch",
  "forbidden",
  "github-unavailable",
  "not-configured",
  "server-error",
] as const

export type Notice = (typeof NOTICES)[number]

/** Notices that report a problem rather than a result. */
export const WARNING_NOTICES: ReadonlySet<Notice> = new Set<Notice>([
  "no-write",
  "not-approved",
  "installation-not-approved",
  "fix-unavailable",
  "sign-in-failed",
  "session-ended",
  "not-found",
  "rate-limited",
  "invalid-branch",
  "forbidden",
  "github-unavailable",
  "not-configured",
  "server-error",
])

export function parseNotice(value: string | null | undefined): Notice | null {
  return value && (NOTICES as readonly string[]).includes(value) ? (value as Notice) : null
}

const NOTICE_OF_CODE: Partial<Record<string, Notice>> = {
  repository_read_only: "no-write",
  person_not_approved: "not-approved",
  person_blocked: "not-approved",
  installation_not_approved: "installation-not-approved",
  admin_required: "forbidden",
  branch_not_found: "invalid-branch",
  github_unavailable: "github-unavailable",
  not_configured: "not-configured",
  nothing_to_fix: "nothing-to-fix",
  finding_not_found: "fix-unavailable",
  report_not_done: "fix-unavailable",
  choice_unavailable: "fix-unavailable",
}

/** The notice for an API failure: what its code says, or else what its status does. */
export function noticeForError(status: number, code: string): Notice {
  if (status === 401) return "session-ended"
  const notice = NOTICE_OF_CODE[code]
  if (notice) return notice
  if (status === 404) return "not-found"
  if (status === 429) return "rate-limited"
  if (status === 403) return "no-write"
  return "server-error"
}

/** A local path with a notice in its query. */
export function withNotice(path: string, notice: Notice): string {
  const [base, query = ""] = path.split("?", 2)
  const params = new URLSearchParams(query)
  params.set("notice", notice)
  return `${base}?${params.toString()}`
}

/** `/code-review/<owner>/<repo>`, encoded. */
export function repoPath(owner: string, repo: string): string {
  return `/code-review/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
}

/**
 * "Sign in with GitHub": always this site's start route, which sets the
 * nonce before it sends the browser to the API.
 */
export function signInUrl(returnTo: string): string {
  const params = new URLSearchParams({ returnTo: safeReturnTo(returnTo) })
  return `/code-review/auth/start?${params.toString()}`
}

/** The GitHub sign-in on the API, coming back to `returnTo` on this site, bound to `nonce`. */
export function apiSignInUrl(apiUrl: string, returnTo: string, nonce: string): string {
  const params = new URLSearchParams({ returnTo: safeReturnTo(returnTo), nonce })
  return `${apiUrl.replace(/\/+$/, "")}/api/v2/github-sessions/start?${params.toString()}`
}

/** GitHub owner and repository names, as GitHub allows them (Lyzard's route rules). */
export const OWNER_PATTERN = /^[A-Za-z0-9-]{1,39}$/
export const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/

/** The owner and repository of a route, or null when they cannot be GitHub names. */
export function repoParams(params: { owner?: string; repo?: string }): { owner: string; repo: string } | null {
  const { owner, repo } = params
  if (!owner || !repo || !OWNER_PATTERN.test(owner) || !REPO_PATTERN.test(repo)) return null
  return { owner, repo }
}
