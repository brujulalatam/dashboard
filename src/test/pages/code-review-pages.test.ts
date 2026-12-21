// @vitest-environment node

/**
 * The code review pages on the server: they only check the GitHub session
 * cookie and mount their screen, which loads its data from the browser. So a
 * page never calls the API while rendering, and never puts the session in it.
 */

import CodeReviewIndex from "@/pages/code-review/index.astro"
import RepositoryPage from "@/pages/code-review/[owner]/[repo]/index.astro"
import ReportPage from "@/pages/code-review/[owner]/[repo]/reports/[id].astro"
import { CODE_REVIEW_COOKIE } from "@/lib/code-review-session"
import { es } from "@/lib/i18n/es"
import { astroContainer, dashboardRequest } from "@/test/astro-container"
import { apiFetch } from "@/test/code-review-fixtures"

const TOKEN = "session-token"
const SIGNED_IN = { [CODE_REVIEW_COOKIE]: TOKEN }
const REPO_PARAMS = { owner: "brujulalatam", repo: "dashboard" }

let api: ReturnType<typeof apiFetch>

beforeEach(() => {
  vi.stubEnv("CODE_REVIEW_SESSION_SECRET", "s".repeat(40))
  vi.stubEnv("API_INTERNAL_URL", "http://api.internal")
  api = apiFetch({})
  vi.stubGlobal("fetch", api.fetch)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function render(page: unknown, path: string, { cookies = {}, params = {} }: { cookies?: Record<string, string>; params?: Record<string, string> } = {}) {
  const container = await astroContainer()
  const response = await container.renderToResponse(page as never, {
    request: dashboardRequest(path, { cookies }),
    params,
    partial: false,
  })
  return { response, html: response.status === 200 ? await response.text() : "" }
}

describe("/code-review", () => {
  test("signed out: what it does and the GitHub sign-in", async () => {
    const { html } = await render(CodeReviewIndex, "/code-review")

    expect(html).toContain(es["cr.title"])
    expect(html).toContain(es["cr.signIn"])
    expect(html).toContain('href="/code-review/auth/start?returnTo=%2Fcode-review"')
    expect(html).not.toContain("/v1/code-review/auth/github")
    expect(html).toContain('name="robots" content="noindex')
    expect(html).not.toMatch(/claude|anthropic|sonnet|opus|haiku/i)
    expect(api.calls).toHaveLength(0)
  })

  test("signed in: a skeleton at once, no API call on the server and no session in the page", async () => {
    const { html } = await render(CodeReviewIndex, "/code-review", { cookies: SIGNED_IN })

    expect(html).toContain(es["cr.repositories"])
    expect(html).toContain('aria-busy="true"')
    expect(html).not.toContain(es["cr.signIn"])
    expect(html).not.toContain(TOKEN)
    expect(api.calls).toHaveLength(0)
  })

  test("a notice from the URL is shown, an unknown one is not", async () => {
    expect((await render(CodeReviewIndex, "/code-review?notice=signed-out")).html).toContain(es["cr.notice.signed-out"])
    expect((await render(CodeReviewIndex, "/code-review?notice=%3Cb%3Ehi")).html).not.toContain("&lt;b&gt;hi")
  })
})

describe("/code-review/[owner]/[repo] and its reports", () => {
  test("mount their screens with a skeleton, without calling the API", async () => {
    const repository = await render(RepositoryPage, "/code-review/brujulalatam/dashboard", { cookies: SIGNED_IN, params: REPO_PARAMS })
    expect(repository.html).toContain("brujulalatam/dashboard")
    expect(repository.html).toContain('aria-busy="true"')

    const report = await render(ReportPage, "/code-review/brujulalatam/dashboard/reports/r1", {
      cookies: SIGNED_IN,
      params: { ...REPO_PARAMS, id: "r1" },
    })
    expect(report.html).toContain(es["cr.reportTitle"])
    expect(report.html).toContain('aria-busy="true"')
    expect(report.html).not.toContain('http-equiv="refresh"')
    expect(api.calls).toHaveLength(0)
  })

  test("names GitHub could not have go back to the list", async () => {
    const repository = await render(RepositoryPage, "/code-review/bad%20owner/x", { cookies: SIGNED_IN, params: { owner: "bad owner", repo: "x" } })
    expect(repository.response.status).toBe(303)
    expect(repository.response.headers.get("location")).toBe("/code-review?notice=not-found")

    const report = await render(ReportPage, "/code-review/brujulalatam/dashboard/reports/..", {
      cookies: SIGNED_IN,
      params: { ...REPO_PARAMS, id: "a/b" },
    })
    expect(report.response.status).toBe(303)
  })
})
