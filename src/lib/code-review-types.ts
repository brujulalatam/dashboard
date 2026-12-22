/**
 * Contract B: the shapes the code review API returns.
 *
 * Mirrors `libs/code-review/src/types.ts` in the backend (documented in its
 * `docs/bot-api.md`, "Appendix: Contract B shapes"), which in turn mirrors
 * Lyzard's own types. Plain types: the dashboard reads them and never builds
 * one. Where the API sends an open string (a finding's category, a progress
 * step) the dashboard keeps the labels it knows in `KNOWN_CATEGORIES` and
 * `KNOWN_STEPS` and shows anything else as it came.
 */

export type Language = "en" | "es"

export type Severity = "critical" | "major" | "minor" | "nit"

export type Verdict = "approve" | "comment" | "request_changes"

export const SEVERITIES: Severity[] = ["critical", "major", "minor", "nit"]

/** Higher is more severe. */
export const SEVERITY_RANK: Record<Severity, number> = { nit: 0, minor: 1, major: 2, critical: 3 }

/** Finding categories with a translated label; the API may send others. */
export const KNOWN_CATEGORIES = [
  "security",
  "bug",
  "reliability",
  "performance",
  "architecture",
  "maintainability",
  "testing",
  "documentation",
  "configuration",
  "dependencies",
] as const

/** Progress steps with a translated label; the API may send others. */
export const KNOWN_STEPS = ["collecting", "single", "part", "synthesis", "recording"] as const

export type ProjectRisk = "low" | "medium" | "high"

export type ProjectStatus = "queued" | "running" | "done" | "failed"

export interface WebUser {
  id: number
  login: string
  name: string | null
  avatarUrl: string
}

/** `pending`: on the waitlist. `blocked`: an admin refused or withdrew access. */
export type AccessStatus = "pending" | "approved" | "blocked"

/** Whether the signed-in person may use Lyzard. */
export interface AccessView {
  status: AccessStatus
  admin: boolean
  /** People on the waitlist; always 0 for someone who is not an admin. */
  pending: number
}

export interface MeResponse {
  user: WebUser
  access: AccessView
}

/** One person in the admins' access list. */
export interface AccessPerson {
  user: WebUser
  status: AccessStatus
  requestedAt: string
  decidedAt: string | null
  decidedBy: string | null
  /** Accounts and organizations they installed Lyzard on. */
  installations: string[]
}

export interface WebRepo {
  installationId: number
  owner: string
  name: string
  private: boolean
  archived: boolean
  description: string | null
  defaultBranch: string
  /** The signed-in user can push: admin, maintain or write. */
  canWrite: boolean
  htmlUrl: string
}

export interface WebPull {
  number: number
  title: string
  author: string
  headRef: string
  draft: boolean
  updatedAt: string
  htmlUrl: string
}

/** Where a state or report is recorded on Stellar. */
export interface AnchorInfo {
  network: string
  seq: number
  /** The transaction that recorded this state (only right after a write). */
  txHash?: string | null
  txUrl: string | null
  /** Address of the contract that holds the record. */
  contractId?: string | null
  contractUrl?: string | null
}

/** A summary of the latest dashboard comment Lyzard saved on a pull request. */
export interface PullStatus {
  owner: string
  repo: string
  number: number
  headSha: string | null
  review: { sha: string; at: string; verdict: Verdict; error: string | null } | null
  openFindings: Record<Severity, number>
  /** The commit Lyzard is reviewing right now, if any. */
  reviewingSha: string | null
  paused: boolean
  ciFailures: number
  commentId: number | null
  commentUrl: string | null
  anchor: AnchorInfo | null
  updatedAt: string
}

/** An open pull request with Lyzard's status on it (null when Lyzard never saved a dashboard there). */
export interface WebPullWithStatus extends WebPull {
  lyzard: PullStatus | null
}

export interface ProjectFinding {
  id: string
  path: string
  startLine: number
  endLine: number
  severity: Severity
  category: string
  title: string
  explanation: string
  recommendation: string
}

export interface ProjectResult {
  summary: string
  architecture: string
  strengths: string[]
  risk: ProjectRisk
  findings: ProjectFinding[]
  recommendations: string[]
}

/** What a review cost. The model name is sent but never shown. */
export interface Usage {
  model: string
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  costUsd: number
  route?: { tier: string; reason: string; adjustments: string[]; attempts: number }
}

export interface ProjectReport {
  id: string
  owner: string
  repo: string
  branch: string
  /** Commit reviewed; null until the branch is resolved. */
  sha: string | null
  requestedBy: string
  language: Language
  status: ProjectStatus
  progress: { step: string; part: number; parts: number } | null
  createdAt: string
  finishedAt: string | null
  error: string | null
  coverage: { filesRead: number; filesTotal: number; charsRead: number; charsTotal: number } | null
  result: ProjectResult | null
  usage: Usage | null
  anchor: AnchorInfo | null
}

export interface RepositoryView {
  repo: WebRepo
  /** The default branch first, the rest alphabetically. */
  branches: string[]
  pulls: WebPullWithStatus[]
  /** Newest first, at most 30. */
  reports: ProjectReport[]
  /** The default project budget in characters (`.lyzard.yml` can change it). */
  maxContextChars: number
}

/** Whether a finished report still matches its record on Stellar; null while unknown or unfinished. */
export type AnchorCheck = "verified" | "mismatch" | "unrecorded" | null

export interface ReposResponse {
  repos: WebRepo[]
  appSlug: string
  installUrl: string
}

export interface TicketResponse {
  token: string
  expiresAt: string
  user: WebUser
}

export type FixStatus = "queued" | "running" | "done" | "failed"

/** What a fix did with one finding. */
export type FixOutcomeStatus = "fixed" | "human" | "not-a-problem" | "failed"

/** One way a person can resolve a finding Lyzard left to them: picking it asks Lyzard to fix it that way. */
export interface FixOption {
  /** Inline Markdown (model text). */
  title: string
  /** Inline Markdown (model text): what it changes and its trade-off. */
  detail: string
}

/** One search-and-replace edit of a prepared change. */
export interface FixEdit {
  path: string
  find: string
  replace: string
}

/**
 * A change to files CI or the build runs on their own that Lyzard wrote but did not commit: a person
 * reads the diff and applies it, or asks Lyzard to commit exactly these edits.
 */
export interface PreparedChange {
  /** Unified diff of the edits, up to 20000 characters; the bot checked it quotes no credential. */
  diff: string
  edits: FixEdit[]
}

export interface FixOutcome {
  findingId: string
  status: FixOutcomeStatus
  /** Model text (or Lyzard's own reason): render as escaped Markdown. */
  note: string
  /** Up to three ways to resolve a finding left to a person (`human` only). */
  options?: FixOption[]
  /** A change to CI or build files waiting for a person to approve it (`human` only). */
  change?: PreparedChange
}

/** What a person picked for a fix of one finding: one of its options, or applying its prepared change. */
export type FixChoice =
  | { kind: "option"; number: 1 | 2 | 3; title: string; detail: string }
  | { kind: "apply"; fromFix: string; diff: string; edits: FixEdit[] }

/**
 * A request to fix findings of a finished report: Lyzard changes the code
 * on a new branch and opens one pull request against the report's branch.
 */
export interface ReportFix {
  id: string
  reportId: string
  owner: string
  repo: string
  /** `finding`: one finding; `all`: every finding not fixed or being fixed yet. */
  scope: "finding" | "all"
  findingIds: string[]
  status: FixStatus
  requestedBy: string
  language: Language
  createdAt: string
  finishedAt: string | null
  error: string | null
  progress: { part: number; parts: number } | null
  pull: { number: number; url: string; branch: string } | null
  outcomes: FixOutcome[]
  usage: Usage | null
  /** What a person picked, when the fix applies an option or a prepared change (absent from older fixes). */
  choice?: FixChoice | null
}

export interface ReportResponse {
  report: ProjectReport
  anchor: AnchorCheck
  /** Fixes asked for from this report, newest first (absent from APIs older than fixes). */
  fixes?: ReportFix[]
}

export interface StartProjectResponse {
  reportId: string
  /** "running" (or a queued one started earlier) when a review of this repository was already under way. */
  status: "queued" | "running"
}
