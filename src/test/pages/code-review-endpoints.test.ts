// @vitest-environment node

/**
 * The code review endpoints against a fake API: the ticket exchange,
 * sign-out and the two actions, with their CSRF and origin locks.
 */

import * as Complete from "@/pages/code-review/auth/complete"
import * as Decide from "@/pages/code-review/access/[id]"
import * as Start from "@/pages/code-review/auth/start"
import * as Logout from "@/pages/code-review/logout"
import * as Projects from "@/pages/code-review/[owner]/[repo]/projects"
import * as Review from "@/pages/code-review/[owner]/[repo]/pulls/[number]/review"
import * as Fixes from "@/pages/code-review/[owner]/[repo]/reports/[id]/fixes"
import { CODE_REVIEW_COOKIE, NONCE_COOKIE, csrfToken } from "@/lib/code-review-session"
import { astroContainer, dashboardRequest, setCookies } from "@/test/astro-container"
import { USER, accessPerson, apiFetch, report, reportFix } from "@/test/code-review-fixtures"

const SECRET = "s".repeat(40)
const TOKEN = "session-token"
const SAME_ORIGIN = { "sec-fetch-site": "same-origin" }
const NONCE = "n".repeat(43)
const complete = (query: string, cookies: Record<string, string> = { [NONCE_COOKIE]: NONCE }) =>
  dashboardRequest(`/code-review/auth/complete${query}`, { cookies })

beforeEach(() => {
  vi.stubEnv("CODE_REVIEW_SESSION_SECRET", SECRET)
  vi.stubEnv("API_INTERNAL_URL", "http://api.internal")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function call(module: object, request: Request, params: Record<string, string> = {}) {
  const container = await astroContainer()
  return container.renderToResponse(module as never, { routeType: "endpoint", request, params })
}

function useApi(routes: Parameters<typeof apiFetch>[0]) {
  const api = apiFetch(routes)
  vi.stubGlobal("fetch", api.fetch)
  return api
}

describe("GET /code-review/auth/start", () => {
  test("sets a nonce only the sign-in routes see and sends it to the API", async () => {
    const response = await call(Start, dashboardRequest("/code-review/auth/start?returnTo=%2Fcode-review%2Fo%2Fr"))

    expect(response.status).toBe(302)
    const location = new URL(response.headers.get("location")!)
    expect(location.origin + location.pathname).toBe("http://localhost:5050/api/v2/github-sessions/start")
    expect(location.searchParams.get("returnTo")).toBe("/code-review/o/r")
    const nonce = location.searchParams.get("nonce")!
    expect(nonce).toMatch(/^[A-Za-z0-9_-]{43}$/)

    const cookie = setCookies(response)[NONCE_COOKIE]
    expect(cookie).toContain(`${NONCE_COOKIE}=${nonce}`)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
    expect(cookie).toMatch(/Path=\/code-review\/auth/i)
    expect(cookie).toMatch(/Max-Age=600/i)
  })

  test("a return path off the site becomes /code-review", async () => {
    const response = await call(Start, dashboardRequest("/code-review/auth/start?returnTo=%2F%2Fevil.example"))
    expect(new URL(response.headers.get("location")!).searchParams.get("returnTo")).toBe("/code-review")
  })
})

describe("GET /code-review/auth/complete", () => {
  test("stores the session in an httpOnly cookie and goes back", async () => {
    const api = useApi({
      "POST /github-sessions": { data: { token: TOKEN, expiresAt: "2030-01-01T00:00:00Z", user: USER } },
    })
    const response = await call(Complete, complete("?ticket=t1&returnTo=%2Fcode-review%2Fo%2Fr"))

    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe("/code-review/o/r")
    expect(api.calls[0]).toMatchObject({ method: "POST", path: "/github-sessions", body: { ticket: "t1", nonce: NONCE } })
    expect(setCookies(response)[NONCE_COOKIE]).toMatch(/Max-Age=0/i)
    const cookie = setCookies(response)[CODE_REVIEW_COOKIE]
    expect(cookie).toContain(`${CODE_REVIEW_COOKIE}=${TOKEN}`)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
  })

  test("never follows a return path off the site", async () => {
    useApi({ "POST /github-sessions": { data: { token: TOKEN, expiresAt: "2030-01-01T00:00:00Z", user: USER } } })
    const response = await call(Complete, complete("?ticket=t1&returnTo=//evil.example"))
    expect(response.headers.get("location")).toBe("/code-review")
  })

  test.each(["ticket_invalid", "ticket_expired"])("a %s refusal is a failed sign-in, with no session", async (code) => {
    useApi({ "POST /github-sessions": { status: code === "ticket_invalid" ? 400 : 401, code } })
    const refused = await call(Complete, complete("?ticket=old"))
    expect(refused.headers.get("location")).toBe("/code-review?notice=sign-in-failed")
    expect(setCookies(refused)[CODE_REVIEW_COOKIE]).toBeUndefined()
    expect(setCookies(refused)[NONCE_COOKIE]).toMatch(/Max-Age=0/i)
  })

  test("without this browser's nonce the ticket is never sent", async () => {
    const api = useApi({ "POST /github-sessions": { data: { token: TOKEN, expiresAt: "2030-01-01T00:00:00Z", user: USER } } })
    const response = await call(Complete, complete("?ticket=t1", {}))
    expect(response.headers.get("location")).toBe("/code-review?notice=sign-in-failed")
    expect(api.calls).toHaveLength(0)
    expect(setCookies(response)[CODE_REVIEW_COOKIE]).toBeUndefined()
  })

  test("an expired session or a missing ticket is a failed sign-in", async () => {
    useApi({ "POST /github-sessions": { data: { token: TOKEN, expiresAt: "2000-01-01T00:00:00Z", user: USER } } })
    const expired = await call(Complete, complete("?ticket=t1"))
    expect(expired.headers.get("location")).toBe("/code-review?notice=sign-in-failed")

    const missing = await call(Complete, complete(""))
    expect(missing.headers.get("location")).toBe("/code-review?notice=sign-in-failed")
    expect(setCookies(missing)[NONCE_COOKIE]).toMatch(/Max-Age=0/i)
  })
})

describe("POST /code-review/access/[id]", () => {
  const decide = (form: Record<string, string>, headers: Record<string, string> = SAME_ORIGIN, id = "9") =>
    call(Decide, dashboardRequest(`/code-review/access/${id}`, { method: "POST", cookies: { [CODE_REVIEW_COOKIE]: TOKEN }, form, headers }), { id })
  const csrf = () => ({ _csrf: csrfToken(TOKEN, SECRET)! })

  test("sends the decision to the API and says what happened", async () => {
    const api = useApi({ "PATCH /people/9": { data: accessPerson(9, "ana", { status: "approved" }) } })
    const response = await decide({ ...csrf(), status: "approved" })
    expect(response.headers.get("location")).toBe("/code-review/access?notice=access-approved")
    expect(api.calls[0]).toMatchObject({ method: "PATCH", path: "/people/9", body: { status: "approved" } })
  })

  test("a forged form, an unknown status or a bad id never reach the API", async () => {
    const api = useApi({})
    expect((await decide({ _csrf: "x", status: "approved" })).headers.get("location")).toBe("/code-review/access?notice=forbidden")
    expect((await decide({ ...csrf(), status: "approved" }, { "sec-fetch-site": "same-site" })).headers.get("location")).toBe("/code-review/access?notice=forbidden")
    expect((await decide({ ...csrf(), status: "admin" })).headers.get("location")).toBe("/code-review/access?notice=server-error")
    expect((await decide({ ...csrf(), status: "approved" }, SAME_ORIGIN, "me")).headers.get("location")).toBe("/code-review/access?notice=server-error")
    expect(api.calls).toHaveLength(0)
  })
})

describe("POST /code-review/logout", () => {
  test("revokes the session and drops the cookie", async () => {
    const api = useApi({ "DELETE /github-sessions/current": {} })
    const response = await call(
      Logout,
      dashboardRequest("/code-review/logout", {
        method: "POST",
        cookies: { [CODE_REVIEW_COOKIE]: TOKEN },
        form: { _csrf: csrfToken(TOKEN, SECRET)! },
        headers: SAME_ORIGIN,
      }),
    )

    expect(response.headers.get("location")).toBe("/code-review?notice=signed-out")
    expect(api.calls[0]).toMatchObject({ method: "DELETE", path: "/github-sessions/current" })
    expect(api.calls[0].headers.authorization).toBe(`Bearer ${TOKEN}`)
    expect(setCookies(response)[CODE_REVIEW_COOKIE]).toMatch(/Max-Age=0/i)
  })

  test("refuses a request without the session's CSRF token", async () => {
    const api = useApi({})
    const response = await call(
      Logout,
      dashboardRequest("/code-review/logout", {
        method: "POST",
        cookies: { [CODE_REVIEW_COOKIE]: TOKEN },
        form: { _csrf: csrfToken("another-session", SECRET)! },
        headers: SAME_ORIGIN,
      }),
    )
    expect(response.headers.get("location")).toBe("/code-review?notice=forbidden")
    expect(api.calls).toHaveLength(0)
  })
})

describe("POST /code-review/[owner]/[repo]/projects", () => {
  const params = { owner: "brujulalatam", repo: "dashboard" }
  const post = (form: Record<string, string>, headers: Record<string, string> = SAME_ORIGIN) =>
    dashboardRequest("/code-review/brujulalatam/dashboard/projects", {
      method: "POST",
      cookies: { [CODE_REVIEW_COOKIE]: TOKEN },
      form: { _csrf: csrfToken(TOKEN, SECRET)!, ...form },
      headers,
    })

  test("starts the review and opens its report", async () => {
    const api = useApi({
      "POST /repositories/brujulalatam/dashboard/reports": { status: 202, data: report({ id: "r42", status: "queued" }) },
    })
    const response = await call(Projects, post({ branch: "main" }), params)

    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe("/code-review/brujulalatam/dashboard/reports/r42")
    expect(api.calls[0].body).toEqual({ branch: "main", language: "es" })
  })

  test("the report is asked for in the dashboard's language", async () => {
    const api = useApi({
      "POST /repositories/brujulalatam/dashboard/reports": { status: 202, data: report({ id: "r43", status: "queued" }) },
    })
    const request = dashboardRequest("/code-review/brujulalatam/dashboard/projects", {
      method: "POST",
      cookies: { [CODE_REVIEW_COOKIE]: TOKEN, lang: "en" },
      form: { _csrf: csrfToken(TOKEN, SECRET)!, branch: "dev" },
      headers: SAME_ORIGIN,
    })
    await call(Projects, request, params)
    expect(api.calls[0].body).toEqual({ branch: "dev", language: "en" })
  })

  test("a review already under way in the repository is shown instead", async () => {
    useApi({
      "POST /repositories/brujulalatam/dashboard/reports": { status: 202, data: report({ id: "r41", status: "running" }) },
    })
    const response = await call(Projects, post({ branch: "main" }), params)
    expect(response.headers.get("location")).toBe("/code-review/brujulalatam/dashboard/reports/r41?notice=project-running")
  })

  test("no write access goes back with the notice", async () => {
    useApi({ "POST /repositories/brujulalatam/dashboard/reports": { status: 403, code: "repository_read_only" } })
    const response = await call(Projects, post({ branch: "main" }), params)
    expect(response.headers.get("location")).toBe("/code-review/brujulalatam/dashboard?notice=no-write")
  })

  test("an expired session drops the cookie and asks to sign in again", async () => {
    useApi({ "POST /repositories/brujulalatam/dashboard/reports": { status: 401, code: "github_session_required" } })
    const response = await call(Projects, post({ branch: "main" }), params)
    expect(response.headers.get("location")).toBe("/code-review?notice=session-ended")
    expect(setCookies(response)[CODE_REVIEW_COOKIE]).toMatch(/Max-Age=0/i)
  })

  test("a cross-site post never reaches the API", async () => {
    const api = useApi({})
    const response = await call(Projects, post({ branch: "main" }, { origin: "https://evil.example" }), params)
    expect(response.headers.get("location")).toBe("/code-review/brujulalatam/dashboard?notice=forbidden")
    expect(api.calls).toHaveLength(0)
  })

  test("an unknown branch comes back with its notice", async () => {
    useApi({ "POST /repositories/brujulalatam/dashboard/reports": { status: 404, code: "branch_not_found" } })
    const response = await call(Projects, post({ branch: "gone" }), params)
    expect(response.headers.get("location")).toBe("/code-review/brujulalatam/dashboard?notice=invalid-branch")
  })

  test("an empty branch is refused here", async () => {
    const api = useApi({})
    const response = await call(Projects, post({ branch: " " }), params)
    expect(response.headers.get("location")).toBe("/code-review/brujulalatam/dashboard?notice=invalid-branch")
    expect(api.calls).toHaveLength(0)
  })
})

describe("POST /code-review/[owner]/[repo]/reports/[id]/fixes", () => {
  const params = { owner: "brujulalatam", repo: "dashboard", id: "r1" }
  const path = "/code-review/brujulalatam/dashboard/reports/r1"
  const post = (form: Record<string, string>, headers: Record<string, string> = SAME_ORIGIN) =>
    dashboardRequest(`${path}/fixes`, {
      method: "POST",
      cookies: { [CODE_REVIEW_COOKIE]: TOKEN },
      form: { _csrf: csrfToken(TOKEN, SECRET)!, ...form },
      headers,
    })
  const useFixesApi = (answer: { status: number; data?: unknown; code?: string }) => useApi({ "POST /repositories/brujulalatam/dashboard/reports/r1/fixes": answer })

  test("sends one finding and goes back to it", async () => {
    const api = useFixesApi({ status: 202, data: reportFix({ id: "x1" }) })
    const response = await call(Fixes, post({ findingId: "f1" }), params)

    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe(`${path}?notice=fix-started#finding-f1`)
    expect(api.calls[0].body).toEqual({ findingId: "f1" })
  })

  test("sends the option or the prepared change a person picked for a finding", async () => {
    const api = useFixesApi({ status: 202, data: reportFix({ id: "x3" }) })
    const option = await call(Fixes, post({ findingId: "f1", option: "2", fromFix: "20261221164506624-55d6f4" }), params)
    expect(option.headers.get("location")).toBe(`${path}?notice=fix-started#finding-f1`)
    await call(Fixes, post({ findingId: "f1", apply: "1", fromFix: "20261221164506624-55d6f4" }), params)
    expect(api.calls.map((item) => item.body)).toEqual([
      { findingId: "f1", option: 2, fromFix: "20261221164506624-55d6f4" },
      { findingId: "f1", apply: true, fromFix: "20261221164506624-55d6f4" },
    ])
  })

  test("a pick without a finding or its fix, out of range or of both kinds never reaches the API", async () => {
    const api = useApi({})
    const forms: Array<Record<string, string>> = [
      { option: "1", fromFix: "x1" },
      { findingId: "f1", option: "4", fromFix: "x1" },
      { findingId: "f1", option: "1.5", fromFix: "x1" },
      { findingId: "f1", apply: "yes", fromFix: "x1" },
      { findingId: "f1", option: "1", apply: "1", fromFix: "x1" },
      // The fix whose outcome the page showed is required, and must look like an id.
      { findingId: "f1", option: "1" },
      { findingId: "f1", apply: "1" },
      { findingId: "f1", option: "1", fromFix: "../x y" },
      { findingId: "f1", apply: "1", fromFix: "x".repeat(101) },
    ]
    for (const form of forms) {
      expect((await call(Fixes, post(form), params)).headers.get("location")).toBe(`${path}?notice=fix-unavailable`)
    }
    expect(api.calls).toHaveLength(0)
  })

  test("an option or a change no longer offered comes back with its notice", async () => {
    useFixesApi({ status: 409, code: "choice_unavailable" })
    expect((await call(Fixes, post({ findingId: "f1", apply: "1", fromFix: "x1" }), params)).headers.get("location")).toBe(`${path}?notice=fix-unavailable`)
  })

  test("without a finding it sends every open one", async () => {
    const api = useFixesApi({ status: 202, data: reportFix({ id: "x2" }) })
    const response = await call(Fixes, post({}), params)
    expect(response.headers.get("location")).toBe(`${path}?notice=fix-started#fixes`)
    expect(api.calls[0].body).toEqual({})
  })

  test("nothing left to fix, or a finding the report does not have, comes back with its notice", async () => {
    useFixesApi({ status: 409, code: "nothing_to_fix" })
    expect((await call(Fixes, post({}), params)).headers.get("location")).toBe(`${path}?notice=nothing-to-fix`)

    useFixesApi({ status: 404, code: "finding_not_found" })
    expect((await call(Fixes, post({ findingId: "zz" }), params)).headers.get("location")).toBe(`${path}?notice=fix-unavailable`)

    useFixesApi({ status: 409, code: "report_not_done" })
    expect((await call(Fixes, post({}), params)).headers.get("location")).toBe(`${path}?notice=fix-unavailable`)
  })

  test("no write access comes back with its notice", async () => {
    useFixesApi({ status: 403, code: "repository_read_only" })
    expect((await call(Fixes, post({ findingId: "f1" }), params)).headers.get("location")).toBe(`${path}?notice=no-write`)
  })

  test("a cross-site post or a malformed finding never reaches the API", async () => {
    const api = useApi({})
    const crossSite = await call(Fixes, post({ findingId: "f1" }, { origin: "https://evil.example" }), params)
    expect(crossSite.headers.get("location")).toBe(`${path}?notice=forbidden`)
    const malformed = await call(Fixes, post({ findingId: "../x y" }), params)
    expect(malformed.headers.get("location")).toBe(`${path}?notice=fix-unavailable`)
    expect(api.calls).toHaveLength(0)
  })
})

describe("POST /code-review/[owner]/[repo]/pulls/[number]/review", () => {
  test("queues the review and comes back", async () => {
    const api = useApi({ "POST /repositories/brujulalatam/dashboard/pulls/12/reviews": { status: 202, data: { status: "queued" } } })
    const response = await call(
      Review,
      dashboardRequest("/code-review/brujulalatam/dashboard/pulls/12/review", {
        method: "POST",
        cookies: { [CODE_REVIEW_COOKIE]: TOKEN },
        form: { _csrf: csrfToken(TOKEN, SECRET)! },
        headers: SAME_ORIGIN,
      }),
      { owner: "brujulalatam", repo: "dashboard", number: "12" },
    )
    expect(response.headers.get("location")).toBe("/code-review/brujulalatam/dashboard?notice=review-started")
    expect(api.calls).toHaveLength(1)
  })

  test("without a session it asks to sign in", async () => {
    const response = await call(
      Review,
      dashboardRequest("/code-review/brujulalatam/dashboard/pulls/12/review", { method: "POST", form: {} }),
      { owner: "brujulalatam", repo: "dashboard", number: "12" },
    )
    expect(response.headers.get("location")).toBe("/code-review?notice=session-ended")
  })
})
