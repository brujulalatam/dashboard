/**
 * Contract B payloads for tests, shaped like the code review API's answers,
 * and a fake `fetch` that serves them by method and path.
 */

import type { AccessPerson, AccessView, ProjectFinding, ProjectReport, PullStatus, ReportFix, RepositoryView, ReposResponse, WebUser } from "@/lib/code-review-types"

export const USER: WebUser = {
  id: 7,
  login: "octocat",
  name: "The Octocat",
  avatarUrl: "https://avatars.githubusercontent.com/u/7?v=4",
}

export const APPROVED: AccessView = { status: "approved", admin: false, pending: 0 }

export function accessPerson(id: number, login: string, overrides: Partial<AccessPerson> = {}): AccessPerson {
  return {
    user: { id, login, name: null, avatarUrl: "" },
    status: "pending",
    requestedAt: "2026-12-21T12:00:00.000Z",
    decidedAt: null,
    decidedBy: null,
    installations: [],
    ...overrides,
  }
}

export const REPOS: ReposResponse = {
  appSlug: "lyzard",
  installUrl: "https://github.com/apps/lyzard/installations/new",
  repos: [
    {
      installationId: 1,
      owner: "brujulalatam",
      name: "dashboard",
      private: false,
      archived: false,
      description: "The signed-in app",
      defaultBranch: "main",
      canWrite: true,
      htmlUrl: "https://github.com/brujulalatam/dashboard",
    },
    {
      installationId: 1,
      owner: "brujulalatam",
      name: "notes",
      private: true,
      archived: true,
      description: null,
      defaultBranch: "main",
      canWrite: false,
      htmlUrl: "https://github.com/brujulalatam/notes",
    },
  ],
}

export const FINDING: ProjectFinding = {
  id: "f1",
  path: "src/lib/session.ts",
  startLine: 10,
  endLine: 14,
  severity: "major",
  category: "security",
  title: "Token compared with `===`",
  explanation: "A plain comparison leaks timing. <script>alert(1)</script>",
  recommendation: "Use `timingSafeEqual`.",
}

export function report(overrides: Partial<ProjectReport> = {}): ProjectReport {
  return {
    id: "r1",
    owner: "brujulalatam",
    repo: "dashboard",
    branch: "main",
    sha: "0123456789abcdef0123456789abcdef01234567",
    requestedBy: "octocat",
    language: "es",
    status: "done",
    progress: null,
    createdAt: "2026-12-17T12:00:00.000Z",
    finishedAt: "2026-12-17T12:05:00.000Z",
    error: null,
    coverage: { filesRead: 40, filesTotal: 42, charsRead: 120_000, charsTotal: 130_000 },
    result: {
      summary: "Solid **overall**.",
      architecture: "Astro pages over a typed client.",
      strengths: ["Typed client"],
      risk: "medium",
      findings: [FINDING, { ...FINDING, id: "f2", severity: "nit", title: "Long line", startLine: 3, endLine: 3 }],
      recommendations: ["Rotate the secret"],
    },
    // A real model id, so the page tests can check it is never shown.
    usage: { model: "claude-sonnet-4-5", inputTokens: 1000, outputTokens: 200, cacheReadTokens: 0, costUsd: 0.42 },
    anchor: {
      network: "testnet",
      seq: 12,
      txHash: "a".repeat(64),
      txUrl: null,
      contractId: `C${"A".repeat(55)}`,
      contractUrl: null,
    },
    ...overrides,
  }
}

export function reportFix(overrides: Partial<ReportFix> = {}): ReportFix {
  return {
    id: "x1",
    reportId: "r1",
    owner: "brujulalatam",
    repo: "dashboard",
    scope: "finding",
    findingIds: ["f1"],
    status: "done",
    requestedBy: "octocat",
    language: "es",
    createdAt: "2026-12-21T12:00:00.000Z",
    finishedAt: "2026-12-21T12:04:00.000Z",
    error: null,
    progress: null,
    pull: { number: 31, url: "https://github.com/brujulalatam/dashboard/pull/31", branch: "lyzard/fix-x1" },
    outcomes: [{ findingId: "f1", status: "fixed", note: "Compares with `timingSafeEqual`." }],
    usage: { model: "claude-sonnet-4-5", inputTokens: 1000, outputTokens: 200, cacheReadTokens: 0, costUsd: 0.12 },
    ...overrides,
  }
}

export function pullStatus(overrides: Partial<PullStatus> = {}): PullStatus {
  return {
    owner: "brujulalatam",
    repo: "dashboard",
    number: 12,
    headSha: "bbbbbbb",
    review: { sha: "aaaaaaa", at: "2026-12-17T09:00:00.000Z", verdict: "request_changes", error: null },
    openFindings: { critical: 0, major: 2, minor: 1, nit: 0 },
    reviewingSha: null,
    paused: false,
    ciFailures: 0,
    commentId: 99,
    commentUrl: "https://github.com/brujulalatam/dashboard/pull/12#issuecomment-99",
    anchor: null,
    updatedAt: "2026-12-17T09:00:00.000Z",
    ...overrides,
  }
}

export function repositoryView(overrides: Partial<RepositoryView> = {}): RepositoryView {
  return {
    repo: REPOS.repos[0],
    branches: ["main", "dev"],
    pulls: [
      {
        number: 12,
        title: "Add the code review screens",
        author: "octocat",
        headRef: "feature/code-review",
        draft: true,
        updatedAt: "2026-12-17T10:00:00.000Z",
        htmlUrl: "https://github.com/brujulalatam/dashboard/pull/12",
        lyzard: pullStatus(),
      },
    ],
    reports: [report()],
    maxContextChars: 1_200_000,
    ...overrides,
  }
}

type Route = { status?: number; body?: unknown } | ((init: RequestInit | undefined) => { status?: number; body?: unknown })

/**
 * A `fetch` that answers `"<METHOD> <path>"` keys (path after
 * `/v1/code-review`) and records every call; anything else is a 404.
 */
export function apiFetch(routes: Record<string, Route>) {
  const calls: { method: string; path: string; headers: Record<string, string>; body: unknown }[] = []
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const method = (init?.method ?? "GET").toUpperCase()
    const path = url.pathname.replace(/^\/v1\/code-review/, "")
    const headers = Object.fromEntries(new Headers(init?.headers).entries())
    calls.push({ method, path, headers, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const route = routes[`${method} ${path}`]
    const answer = typeof route === "function" ? route(init) : route
    if (!answer) return new Response(JSON.stringify({ error: "not-found" }), { status: 404 })
    const status = answer.status ?? 200
    if (status === 204) return new Response(null, { status })
    return new Response(answer.body === undefined ? "" : JSON.stringify(answer.body), {
      status,
      headers: { "Content-Type": "application/json" },
    })
  }
  return { fetch: fetcher as typeof fetch, calls }
}

/**
 * A browser `fetch` for the screens: answers `"<METHOD> <path>"` keys (path
 * after `/api/code-review`) and records every call; anything else is a 404.
 */
export function browserFetch(routes: Record<string, Route>) {
  const calls: { method: string; path: string }[] = []
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost:3002")
    const method = (init?.method ?? "GET").toUpperCase()
    const path = url.pathname.replace(/^\/api\/code-review/, "")
    calls.push({ method, path })
    const route = routes[`${method} ${path}`]
    const answer = typeof route === "function" ? route(init) : route
    if (!answer) return Response.json({ error: "not-found" }, { status: 404 })
    return Response.json(answer.body ?? null, { status: answer.status ?? 200 })
  }
  return { fetch: fetcher as typeof fetch, calls }
}
