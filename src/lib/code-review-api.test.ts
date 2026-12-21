// @vitest-environment node

/**
 * The code review client against Contract B: the paths, the Bearer token, the
 * body, and how a failure reads (status plus the API's `{ error }` code).
 */

import { CodeReviewApiError, createCodeReviewApi } from "@/lib/code-review-api"
import { APPROVED, REPOS, USER, apiFetch, report, repositoryView } from "@/test/code-review-fixtures"

const BASE = "https://api.example.test/"

describe("createCodeReviewApi", () => {
  test("signs every call with the session token under /v1/code-review", async () => {
    const api = apiFetch({ "GET /me": { body: { user: USER, access: APPROVED } }, "GET /repos": { body: REPOS } })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })

    expect(await client.me()).toEqual({ user: USER, access: APPROVED })
    expect(await client.repos()).toEqual(REPOS)
    expect(api.calls.map((call) => call.path)).toEqual(["/me", "/repos"])
    for (const call of api.calls) expect(call.headers.authorization).toBe("Bearer tok")
  })

  test("exchanges the ticket without a token", async () => {
    const api = apiFetch({
      "POST /auth/ticket": { body: { token: "new", expiresAt: "2030-01-01T00:00:00Z", user: USER } },
    })
    const client = createCodeReviewApi({ baseUrl: BASE, fetch: api.fetch })

    const session = await client.exchangeTicket("t-1", "n-1")
    expect(session.token).toBe("new")
    expect(api.calls[0].body).toEqual({ ticket: "t-1", nonce: "n-1" })
    expect(api.calls[0].headers.authorization).toBeUndefined()
  })

  test("encodes the route segments and sends the branch as JSON", async () => {
    const api = apiFetch({
      "GET /repos/a-b/c.d": { body: repositoryView() },
      "POST /repos/a-b/c.d/projects": { status: 202, body: { reportId: "r9", status: "queued" } },
      "POST /repos/a-b/c.d/pulls/12/review": { status: 202, body: { status: "queued" } },
      "GET /repos/a-b/c.d/reports/r%2F1": { body: { report: report(), anchor: "verified" } },
    })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })

    await client.repository("a-b", "c.d")
    expect(await client.startProject("a-b", "c.d", "feature/x", "en")).toEqual({ reportId: "r9", status: "queued" })
    expect(api.calls[1].body).toEqual({ branch: "feature/x", language: "en" })
    expect(api.calls[1].headers["content-type"]).toBe("application/json")
    await client.reviewPull("a-b", "c.d", 12)
    expect((await client.report("a-b", "c.d", "r/1")).anchor).toBe("verified")
  })

  test("asks for a fix of one finding, or of every open finding", async () => {
    const api = apiFetch({ "POST /repos/o/r/reports/r1/fixes": { status: 202, body: { fix: { id: "x1" } } } })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })

    expect((await client.requestFix("o", "r", "r1", "f1")).fix.id).toBe("x1")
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
    const api = apiFetch({ "POST /repos/o/r/pulls/1/review": { status: 403, body: { error: "no-write" } } })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })

    const error = await client.reviewPull("o", "r", 1).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(CodeReviewApiError)
    expect(error).toMatchObject({ status: 403, code: "no-write", unauthorized: false })
  })

  test("logout answers 204 with no body", async () => {
    const api = apiFetch({ "POST /auth/logout": { status: 204 } })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })
    await expect(client.logout()).resolves.toBeNull()
  })

  test("GitHub and configuration outages keep their codes", async () => {
    const api = apiFetch({ "GET /repos": { status: 502, body: { error: "github-unavailable" } }, "GET /me": { status: 503 } })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })
    await expect(client.repos()).rejects.toMatchObject({ status: 502, code: "github-unavailable" })
    await expect(client.me()).rejects.toMatchObject({ status: 503, code: "not-configured" })
  })

  test("a 401 without a body reads as unauthorized", async () => {
    const api = apiFetch({ "GET /me": { status: 401 } })
    const client = createCodeReviewApi({ baseUrl: BASE, token: "tok", fetch: api.fetch })

    await expect(client.me()).rejects.toMatchObject({ status: 401, code: "unauthorized", unauthorized: true })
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
