// @vitest-environment node

/**
 * The JSON routes the code review screens load from: they add the httpOnly
 * GitHub session on the server, keep the API's refusals, and drop a dead
 * session.
 */

import * as Access from "@/pages/api/code-review/access"
import * as Me from "@/pages/api/code-review/me"
import * as Repos from "@/pages/api/code-review/repos"
import * as Repository from "@/pages/api/code-review/repos/[owner]/[repo]"
import * as Report from "@/pages/api/code-review/repos/[owner]/[repo]/reports/[id]"
import { CODE_REVIEW_COOKIE, csrfToken } from "@/lib/code-review-session"
import { astroContainer, dashboardRequest, setCookies } from "@/test/astro-container"
import { APPROVED, REPOS, USER, accessPerson, apiFetch, report, repositoryView } from "@/test/code-review-fixtures"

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
  const api = useApi({ "GET /me": { body: { user: USER, access: APPROVED } } })
  const response = await call(Me, "/api/code-review/me")
  expect(response.status).toBe(200)
  expect(response.headers.get("cache-control")).toBe("no-store")
  expect(await response.json()).toEqual({ user: USER, access: APPROVED, csrf: csrfToken(TOKEN, SECRET) })
  expect(api.calls[0].headers.authorization).toBe(`Bearer ${TOKEN}`)
})

test("repos, a repository and a report come through as the API gives them", async () => {
  useApi({
    "GET /repos": { body: REPOS },
    "GET /repos/brujulalatam/dashboard": { body: repositoryView() },
    "GET /repos/brujulalatam/dashboard/reports/r1": { body: { report: report(), anchor: "verified", fixes: [] } },
  })
  const params = { owner: "brujulalatam", repo: "dashboard" }
  expect(await (await call(Repos, "/api/code-review/repos")).json()).toEqual(REPOS)
  expect(await (await call(Repository, "/api/code-review/repos/brujulalatam/dashboard", { params })).json()).toEqual(repositoryView())
  const reportResponse = await call(Report, "/api/code-review/repos/brujulalatam/dashboard/reports/r1", { params: { ...params, id: "r1" } })
  expect(await reportResponse.json()).toMatchObject({ anchor: "verified", fixes: [] })
})

test("the waitlist comes through for an admin, and its refusal for anyone else", async () => {
  useApi({ "GET /access": { body: { people: [accessPerson(9, "ana")] } } })
  expect(await (await call(Access, "/api/code-review/access")).json()).toEqual({ people: [accessPerson(9, "ana")] })
  useApi({ "GET /access": { status: 403, body: { error: "forbidden" } } })
  const refused = await call(Access, "/api/code-review/access")
  expect(refused.status).toBe(403)
  expect(await refused.json()).toEqual({ error: "forbidden" })
})

test("no session, no call; a dead one drops the cookie", async () => {
  const api = useApi({ "GET /repos": { status: 401, body: { error: "unauthorized" } } })
  const none = await call(Repos, "/api/code-review/repos", { cookies: {} })
  expect(none.status).toBe(401)
  expect(api.calls).toHaveLength(0)

  const dead = await call(Repos, "/api/code-review/repos")
  expect(dead.status).toBe(401)
  expect(await dead.json()).toEqual({ error: "unauthorized" })
  expect(setCookies(dead)[CODE_REVIEW_COOKIE]).toMatch(/Max-Age=0/i)
})

test("refusals keep their status and code; an unreachable API is a 502", async () => {
  useApi({ "GET /repos": { status: 502, body: { error: "github-unavailable" } } })
  const down = await call(Repos, "/api/code-review/repos")
  expect(down.status).toBe(502)
  expect(await down.json()).toEqual({ error: "github-unavailable" })

  vi.stubGlobal("fetch", async () => {
    throw new TypeError("connect ECONNREFUSED")
  })
  const unreachable = await call(Repos, "/api/code-review/repos")
  expect(unreachable.status).toBe(502)
  expect(await unreachable.json()).toEqual({ error: "unreachable" })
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
