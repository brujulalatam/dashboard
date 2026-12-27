// @vitest-environment node

/**
 * The code review client: the paths, the Bearer token, the body, and how a
 * failure reads (its status and the API's code).
 */

import { ApiError } from "@/lib/api-answer"
import { createCodeReviewApi } from "@/lib/code-review-api"
import { APPROVED, REPOS, USER, accessPerson, apiFetch, report, reportFix, repositoryView } from "@/test/code-review-fixtures"

const BASE = "https://api.example.test/"

describe("createCodeReviewApi", () => {
  test("signs every call with the session token under /api/v2", async () => {
    const api = apiFetch({ "GET /people/me": { data: { user: USER, access: APPROVED } }, "GET /repositories": { data: REPOS } })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })

    expect(await client.me()).toEqual({ user: USER, access: APPROVED })
    expect(await client.repos()).toEqual(REPOS)
    expect(api.calls.map((call) => call.path)).toEqual(["/people/me", "/repositories"])
    for (const call of api.calls) expect(call.headers.authorization).toBe("Bearer tok")
  })

  test("exchanges the ticket without a token", async () => {
    const api = apiFetch({
      "POST /github-sessions": { data: { token: "new", expiresAt: "2030-01-01T00:00:00Z", user: USER } },
    })
    const client = createCodeReviewApi({ baseUrl: BASE, fetch: api.fetch })

    const session = await client.exchangeTicket("t-1", "n-1")
    expect(session.token).toBe("new")
    expect(api.calls[0].body).toEqual({ ticket: "t-1", nonce: "n-1" })
    expect(api.calls[0].headers.authorization).toBeUndefined()
  })

  test("encodes the route segments and sends the branch as JSON", async () => {
    const api = apiFetch({
      "GET /repositories/a-b/c.d": { data: repositoryView() },
      "POST /repositories/a-b/c.d/reports": { status: 202, data: report({ id: "r9", status: "queued" }) },
      "POST /repositories/a-b/c.d/pulls/12/reviews": { status: 202, data: { status: "queued" } },
      "GET /repositories/a-b/c.d/reports/r%2F1": { data: { report: report(), anchor: "verified" } },
    })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })

    await client.repository("a-b", "c.d")
    expect(await client.startProject("a-b", "c.d", "feature/x", "en")).toMatchObject({ id: "r9", status: "queued" })
    expect(api.calls[1].body).toEqual({ branch: "feature/x", language: "en" })
    expect(api.calls[1].headers["content-type"]).toBe("application/json")
    await client.reviewPull("a-b", "c.d", 12)
    expect((await client.report("a-b", "c.d", "r/1")).anchor).toBe("verified")
  })

  test("asks for a fix of one finding, or of every open finding", async () => {
    const api = apiFetch({ "POST /repositories/o/r/reports/r1/fixes": { status: 202, data: reportFix({ id: "x1" }) } })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })

    expect((await client.requestFix("o", "r", "r1", "f1")).id).toBe("x1")
    await client.requestFix("o", "r", "r1")
    await client.requestFix("o", "r", "r1", "f1", { option: 2, fromFix: "x7" })
    await client.requestFix("o", "r", "r1", "f1", { apply: true, fromFix: "x7" })
    // A pick needs a finding: without one it is every open finding, as before.
    await client.requestFix("o", "r", "r1", undefined, { option: 1, fromFix: "x7" })
    expect(api.calls.map((call) => call.body)).toEqual([
      { findingId: "f1" },
      {},
      { findingId: "f1", option: 2, fromFix: "x7" },
      { findingId: "f1", apply: true, fromFix: "x7" },
      {},
    ])
  })

  test("a refusal carries the status and the API's code", async () => {
    const api = apiFetch({ "POST /repositories/o/r/pulls/1/reviews": { status: 403, code: "repository_read_only" } })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })

    const error = await client.reviewPull("o", "r", 1).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 403, code: "repository_read_only", unauthorized: false })
  })

  test("logout revokes the session", async () => {
    const api = apiFetch({ "DELETE /github-sessions/current": {} })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })
    await expect(client.logout()).resolves.toBeNull()
  })

  test("GitHub and configuration outages keep their codes", async () => {
    const api = apiFetch({ "GET /repositories": { status: 502, code: "github_unavailable" }, "GET /people/me": { status: 503, code: "not_configured" } })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })
    await expect(client.repos()).rejects.toMatchObject({ status: 502, code: "github_unavailable" })
    await expect(client.me()).rejects.toMatchObject({ status: 503, code: "not_configured" })
  })

  test("a session that ended reads as unauthorized", async () => {
    const api = apiFetch({ "GET /people/me": { status: 401, code: "github_session_required" } })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })

    await expect(client.me()).rejects.toMatchObject({ status: 401, code: "github_session_required", unauthorized: true })
  })

  test("reads the whole waitlist, however many pages it takes", async () => {
    const people = [accessPerson(1, "ana"), accessPerson(2, "beto")]
    const pages = people.map((person, offset) => ({ items: [person], total: 2, limit: 1, offset }))
    const api = apiFetch({ "GET /people": () => ({ data: pages.shift() }) })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })
    expect(await client.people()).toEqual(people)
    expect(api.calls).toHaveLength(2)
  })

  test("no token means no call at all", async () => {
    const api = apiFetch({})
    const client = createCodeReviewApi({ baseUrl: BASE, token: null, fetch: api.fetch })

    await expect(client.repos()).rejects.toMatchObject({ status: 401 })
    expect(api.calls).toHaveLength(0)
  })

  test("a network failure is status 0, code unreachable", async () => {
    const client = createCodeReviewApi({
      baseUrl: BASE,
      token: "tok",
      fetch: (async () => {
        throw new TypeError("fetch failed")
      }) as typeof fetch,
    })

    await expect(client.repos()).rejects.toMatchObject({ status: 0, code: "unreachable" })
  })
})
