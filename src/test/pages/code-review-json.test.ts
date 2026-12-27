// @vitest-environment node

/**
 * The JSON routes the code review screens load from: they add the httpOnly
 * GitHub session on the server, keep the API's refusals, and drop a dead
 * session.
 */

import * as People from "@/pages/api/code-review/people"
import * as Me from "@/pages/api/code-review/me"
import * as Repos from "@/pages/api/code-review/repos"
import * as Repository from "@/pages/api/code-review/repos/[owner]/[repo]"
import * as Report from "@/pages/api/code-review/repos/[owner]/[repo]/reports/[id]"
import { CODE_REVIEW_COOKIE, csrfToken } from "@/lib/code-review-session"
import { page } from "@/test/answers"
import { astroContainer, dashboardRequest, setCookies } from "@/test/astro-container"
import { APPROVED, REPOS, USER, accessPerson, apiFetch, report, repositoryView } from "@/test/code-review-fixtures"

const dataOf = async (response: Response) => (await response.json()).data
const SECRET = "s".repeat(40)
const TOKEN = "session-token"
const SIGNED_IN = { [CODE_REVIEW_COOKIE]: TOKEN }

beforeEach(() => {
  vi.stubEnv("CODE_REVIEW_SESSION_SECRET", SECRET)
  vi.stubEnv("API_INTERNAL_URL", "http://api.internal")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function useApi(routes: Parameters<typeof apiFetch>[0]) {
  const api = apiFetch(routes)
  vi.stubGlobal("fetch", api.fetch)
  return api
}

async function call(
  module: object,
  path: string,
  { cookies = SIGNED_IN, params = {}, headers = {} }: { cookies?: Record<string, string>; params?: Record<string, string>; headers?: Record<string, string> } = {},
) {
  const container = await astroContainer()
  return container.renderToResponse(module as never, { routeType: "endpoint", request: dashboardRequest(path, { cookies, headers }), params })
}

test("me: the user and the CSRF token of the session, read with the session token", async () => {
  const api = useApi({ "GET /people/me": { data: { user: USER, access: APPROVED } } })
  const response = await call(Me, "/api/code-review/me")
  expect(response.status).toBe(200)
  expect(response.headers.get("cache-control")).toBe("no-store")
  expect((await response.json()).data).toEqual({ user: USER, access: APPROVED, csrf: csrfToken(TOKEN, SECRET) })
  expect(api.calls[0].headers.authorization).toBe(`Bearer ${TOKEN}`)
})

test("repos, a repository and a report come through as the API gives them", async () => {
  useApi({
    "GET /repositories": { data: REPOS },
    "GET /repositories/brujulalatam/dashboard": { data: repositoryView() },
    "GET /repositories/brujulalatam/dashboard/reports/r1": { data: { report: report(), anchor: "verified", fixes: [] } },
  })
  const params = { owner: "brujulalatam", repo: "dashboard" }
  expect(await dataOf(await call(Repos, "/api/code-review/repos"))).toEqual(REPOS)
  expect(await dataOf(await call(Repository, "/api/code-review/repos/brujulalatam/dashboard", { params }))).toEqual(repositoryView())
  const reportResponse = await call(Report, "/api/code-review/repos/brujulalatam/dashboard/reports/r1", { params: { ...params, id: "r1" } })
  expect(await dataOf(reportResponse)).toMatchObject({ anchor: "verified", fixes: [] })
})

test("the waitlist comes through for an admin, and its refusal for anyone else", async () => {
  useApi({ "GET /people": { data: page([accessPerson(9, "ana")]) } })
  expect(await dataOf(await call(People, "/api/code-review/people"))).toEqual([accessPerson(9, "ana")])
  useApi({ "GET /people": { status: 403, code: "admin_required" } })
  const refused = await call(People, "/api/code-review/people")
  expect(refused.status).toBe(403)
  expect(await refused.json()).toMatchObject({ status: 403, code: "admin_required", data: null })
})

test("no session, no call; a dead one drops the cookie", async () => {
  const api = useApi({ "GET /repositories": { status: 401, code: "github_session_required" } })
  const none = await call(Repos, "/api/code-review/repos", { cookies: {} })
  expect(none.status).toBe(401)
  expect(api.calls).toHaveLength(0)

  const dead = await call(Repos, "/api/code-review/repos")
  expect(dead.status).toBe(401)
  expect(await dead.json()).toMatchObject({ code: "github_session_required" })
  expect(setCookies(dead)[CODE_REVIEW_COOKIE]).toMatch(/Max-Age=0/i)
})

test("refusals keep their status and code; an unreachable API is a 502", async () => {
  useApi({ "GET /repositories": { status: 502, code: "github_unavailable" } })
  const down = await call(Repos, "/api/code-review/repos")
  expect(down.status).toBe(502)
  expect(await down.json()).toMatchObject({ status: 502, code: "github_unavailable" })

  vi.stubGlobal("fetch", async () => {
    throw new TypeError("connect ECONNREFUSED")
  })
  const unreachable = await call(Repos, "/api/code-review/repos")
  expect(unreachable.status).toBe(502)
  expect(await unreachable.json()).toMatchObject({ code: "unreachable" })
})

test("names GitHub could not have, and cross-site requests, get nothing", async () => {
  const api = useApi({})
  const bad = await call(Repository, "/api/code-review/repos/x/y", { params: { owner: "bad owner", repo: "y" } })
  expect(bad.status).toBe(404)
  const badId = await call(Report, "/api/code-review/repos/x/y/reports/z", { params: { owner: "x", repo: "y", id: "a/b" } })
  expect(badId.status).toBe(404)
  const cross = await call(Me, "/api/code-review/me", { headers: { "sec-fetch-site": "cross-site" } })
  expect(cross.status).toBe(403)
  expect(api.calls).toHaveLength(0)
})
