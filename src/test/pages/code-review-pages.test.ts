// @vitest-environment node

/**
 * The code review pages rendered on the server against a mocked Contract B:
 * signed out, signed in, an expired session, and each state of a report.
 */

import CodeReviewIndex from "@/pages/code-review/index.astro"
import RepositoryPage from "@/pages/code-review/[owner]/[repo]/index.astro"
import ReportPage from "@/pages/code-review/[owner]/[repo]/reports/[id].astro"
import { CODE_REVIEW_COOKIE, csrfToken } from "@/lib/code-review-session"
import { es } from "@/lib/i18n/es"
import { astroContainer, dashboardRequest, setCookies } from "@/test/astro-container"
import { REPOS, USER, apiFetch, pullStatus, report, reportFix, repositoryView } from "@/test/code-review-fixtures"

const SECRET = "s".repeat(40)
const TOKEN = "session-token"
const SIGNED_IN = { [CODE_REVIEW_COOKIE]: TOKEN }
const REPO_PARAMS = { owner: "brujulalatam", repo: "dashboard" }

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

async function render(page: unknown, path: string, { cookies = {}, params = {} }: { cookies?: Record<string, string>; params?: Record<string, string> } = {}) {
  const container = await astroContainer()
  const response = await container.renderToResponse(page as never, {
    request: dashboardRequest(path, { cookies }),
    params,
    partial: false,
  })
  return { response, html: response.status === 200 || response.status === 404 ? await response.text() : "" }
}

describe("/code-review", () => {
  test("signed out: what it does and the GitHub sign-in, through the API", async () => {
    const api = useApi({})
    const { html } = await render(CodeReviewIndex, "/code-review")

    expect(html).toContain(es["cr.title"])
    expect(html).toContain(es["cr.signIn"])
    expect(html).toContain('href="/code-review/auth/start?returnTo=%2Fcode-review"')
    expect(html).not.toContain("/v1/code-review/auth/github")
    expect(html).toContain('name="robots" content="noindex')
    expect(api.calls).toHaveLength(0)
  })

  test("the page never names the model or its maker", async () => {
    useApi({})
    const { html } = await render(CodeReviewIndex, "/code-review")
    expect(html).not.toMatch(/claude|anthropic|sonnet|opus|haiku/i)
  })

  test("signed in: the repositories, the install link and sign-out with a CSRF token", async () => {
    useApi({ "GET /me": { body: { user: USER } }, "GET /repos": { body: REPOS } })
    const { html } = await render(CodeReviewIndex, "/code-review", { cookies: SIGNED_IN })

    expect(html).toContain('href="/code-review/brujulalatam/dashboard"')
    expect(html).toContain("brujulalatam/notes")
    expect(html).toContain(es["cr.private"])
    expect(html).toContain(es["cr.readOnly"])
    expect(html).toContain(REPOS.installUrl)
    expect(html).toContain(USER.login)
    expect(html).toContain(`value="${csrfToken(TOKEN, SECRET)}"`)
    expect(html).toContain('action="/code-review/logout"')
  })

  test("an expired session drops the cookie and says so", async () => {
    useApi({ "GET /me": { status: 401, body: { error: "unauthorized" } }, "GET /repos": { status: 401 } })
    const { response, html } = await render(CodeReviewIndex, "/code-review", { cookies: SIGNED_IN })

    expect(html).toContain(es["cr.notice.session-ended"])
    expect(html).toContain(es["cr.signIn"])
    expect(setCookies(response)[CODE_REVIEW_COOKIE]).toMatch(/Max-Age=0/i)
  })

  test("an API outage is an error state, not a sign-in", async () => {
    useApi({ "GET /me": { status: 500, body: { error: "server-error" } }, "GET /repos": { status: 500 } })
    const { html } = await render(CodeReviewIndex, "/code-review", { cookies: SIGNED_IN })
    expect(html).toContain(es["cr.loadError"])
  })

  test("GitHub being down is named", async () => {
    useApi({ "GET /me": { body: { user: USER } }, "GET /repos": { status: 502, body: { error: "github-unavailable" } } })
    const { html } = await render(CodeReviewIndex, "/code-review", { cookies: SIGNED_IN })
    expect(html).toContain(es["cr.notice.github-unavailable"])
    expect(html).toContain(es["cr.loadError"])
  })

  test("a notice from the URL is shown, an unknown one is not", async () => {
    useApi({})
    expect((await render(CodeReviewIndex, "/code-review?notice=signed-out")).html).toContain(es["cr.notice.signed-out"])
    expect((await render(CodeReviewIndex, "/code-review?notice=%3Cb%3Ehi")).html).not.toContain("&lt;b&gt;hi")
  })
})

describe("/code-review/[owner]/[repo]", () => {
  test("pull requests with Lyzard's status, the project form and the reports", async () => {
    useApi({ "GET /me": { body: { user: USER } }, "GET /repos/brujulalatam/dashboard": { body: repositoryView() } })
    const { html } = await render(RepositoryPage, "/code-review/brujulalatam/dashboard", { cookies: SIGNED_IN, params: REPO_PARAMS })

    expect(html).toContain("#12")
    expect(html).toContain(es["cr.draft"])
    expect(html).toContain(es["cr.pull.verdict.request_changes"])
    expect(html).toContain(es["cr.pull.outdated"])
    expect(html).toContain(es["cr.pull.openFindings.other"].replace("{count}", "3"))
    expect(html).toContain("https://github.com/brujulalatam/dashboard/pull/12#issuecomment-99")
    expect(html).toContain('action="/code-review/brujulalatam/dashboard/pulls/12/review"')
    expect(html).toContain('action="/code-review/brujulalatam/dashboard/projects"')
    expect(html).toContain('<option value="dev">dev</option>')
    expect(html).toContain('href="/code-review/brujulalatam/dashboard/reports/r1"')
  })

  test("a pull request Lyzard is reviewing says so, and one it never saw says nothing", async () => {
    const view = repositoryView()
    view.pulls = [
      { ...view.pulls[0], lyzard: pullStatus({ reviewingSha: "bbbbbbb" }) },
      { ...view.pulls[0], number: 13, lyzard: null },
    ]
    useApi({ "GET /me": { body: { user: USER } }, "GET /repos/brujulalatam/dashboard": { body: view } })
    const { html } = await render(RepositoryPage, "/code-review/brujulalatam/dashboard", { cookies: SIGNED_IN, params: REPO_PARAMS })

    expect(html).toContain(es["cr.pull.reviewing"])
    expect(html).not.toContain(es["cr.pull.outdated"])
    expect(html).toContain("#13")
  })

  test("without write access there are no forms", async () => {
    const readOnly = repositoryView({ repo: { ...REPOS.repos[0], canWrite: false } })
    useApi({ "GET /me": { body: { user: USER } }, "GET /repos/brujulalatam/dashboard": { body: readOnly } })
    const { html } = await render(RepositoryPage, "/code-review/brujulalatam/dashboard", { cookies: SIGNED_IN, params: REPO_PARAMS })

    expect(html).toContain(es["cr.needsWrite"])
    expect(html).not.toContain("/projects\"")
    expect(html).not.toContain("/review\"")
  })

  test("a repository the person cannot see goes back to the list", async () => {
    useApi({ "GET /me": { body: { user: USER } }, "GET /repos/brujulalatam/dashboard": { status: 404, body: { error: "not-found" } } })
    const { response } = await render(RepositoryPage, "/code-review/brujulalatam/dashboard", { cookies: SIGNED_IN, params: REPO_PARAMS })

    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe("/code-review?notice=not-found")
  })
})

describe("/code-review/[owner]/[repo]/reports/[id]", () => {
  const params = { ...REPO_PARAMS, id: "r1" }
  const path = "/code-review/brujulalatam/dashboard/reports/r1"

  test("a finished report: findings by severity, escaped text and the Stellar record", async () => {
    useApi({
      "GET /me": { body: { user: USER } },
      "GET /repos/brujulalatam/dashboard/reports/r1": { body: { report: report(), anchor: "verified" } },
    })
    const { html } = await render(ReportPage, path, { cookies: SIGNED_IN, params })

    expect(html).toContain(es["cr.reportTitle"])
    expect(html).toContain("<strong>overall</strong>")
    expect(html).not.toContain("<script>alert(1)</script>")
    expect(html).toContain("https://github.com/brujulalatam/dashboard/blob/0123456789abcdef0123456789abcdef01234567/src/lib/session.ts#L10-L14")
    expect(html).toContain(es["cr.severity.major"])
    expect(html).toContain(`https://stellar.expert/explorer/testnet/tx/${"a".repeat(64)}`)
    expect(html).not.toContain('http-equiv="refresh"')
    expect(html).not.toMatch(/claude|anthropic|sonnet/i)
  })

  test("a report being written refreshes itself and shows its progress", async () => {
    const running = report({ status: "running", result: null, progress: { step: "part", part: 2, parts: 5 } })
    useApi({
      "GET /me": { body: { user: USER } },
      "GET /repos/brujulalatam/dashboard/reports/r1": { body: { report: running, anchor: null } },
    })
    const { html } = await render(ReportPage, path, { cookies: SIGNED_IN, params })

    expect(html).toMatch(/http-equiv="refresh" content="6"/)
    expect(html).toContain(es["cr.progress.part"].replace("{part}", "2").replace("{parts}", "5"))
  })

  test("a failed report offers to try again to someone who can write", async () => {
    const failed = report({ status: "failed", result: null, error: "The branch could not be read." })
    useApi({
      "GET /me": { body: { user: USER } },
      "GET /repos/brujulalatam/dashboard/reports/r1": { body: { report: failed, anchor: null } },
      "GET /repos": { body: REPOS },
    })
    const { html } = await render(ReportPage, path, { cookies: SIGNED_IN, params })

    expect(html).toContain(es["cr.failed"])
    expect(html).toContain("The branch could not be read.")
    expect(html).toContain(es["cr.tryAgain"])
    expect(html).toContain('name="branch" value="main"')
  })

  test("a report that does not match its record says so", async () => {
    useApi({
      "GET /me": { body: { user: USER } },
      "GET /repos/brujulalatam/dashboard/reports/r1": { body: { report: report(), anchor: "mismatch" } },
    })
    const { html } = await render(ReportPage, path, { cookies: SIGNED_IN, params })
    expect(html).toContain(es["cr.anchor.mismatch"])
  })

  test("someone who can write sends findings to be fixed, one by one or all at once", async () => {
    useApi({
      "GET /me": { body: { user: USER } },
      "GET /repos/brujulalatam/dashboard/reports/r1": { body: { report: report(), anchor: "verified", fixes: [] } },
      "GET /repos": { body: REPOS },
    })
    const { html } = await render(ReportPage, path, { cookies: SIGNED_IN, params })

    expect(html).toContain('action="/code-review/brujulalatam/dashboard/reports/r1/fixes"')
    expect(html).toContain('name="findingId" value="f1"')
    expect(html).toContain('name="findingId" value="f2"')
    expect(html).toContain(es["cr.fix.all"].replace("{count}", "2"))
    expect(html).toContain('id="finding-f1"')
    expect(html).not.toContain('http-equiv="refresh"')
  })

  test("each finding shows its fix: a pull request, a note for a person, or one being fixed", async () => {
    const fixes = [
      reportFix({ id: "x2", findingIds: ["f2"], status: "running", pull: null, outcomes: [], progress: null }),
      reportFix({
        id: "x1",
        scope: "all",
        findingIds: ["f1"],
        outcomes: [{ findingId: "f1", status: "fixed", note: "Uses `timingSafeEqual` <script>alert(2)</script>" }],
      }),
    ]
    useApi({
      "GET /me": { body: { user: USER } },
      "GET /repos/brujulalatam/dashboard/reports/r1": { body: { report: report(), anchor: "verified", fixes } },
      "GET /repos": { body: REPOS },
    })
    const { html } = await render(ReportPage, path, { cookies: SIGNED_IN, params })

    expect(html).toContain('href="https://github.com/brujulalatam/dashboard/pull/31"')
    expect(html).toContain(es["cr.fix.fixedIn"].replace("{number}", "31"))
    expect(html).toContain("<code>timingSafeEqual</code>")
    expect(html).not.toContain("<script>alert(2)</script>")
    expect(html).toContain(es["cr.fix.fixing"])
    expect(html).toContain(es["cr.fixes.title"])
    expect(html).toContain(es["cr.fixes.all"].replace("{count}", "1"))
    // Both findings are covered: no buttons, and the page refreshes while the fix runs.
    expect(html).not.toContain('name="findingId"')
    expect(html).not.toContain(es["cr.fix.all"].replace("{count}", "0"))
    expect(html).toMatch(/http-equiv="refresh" content="15"/)
    expect(html).not.toMatch(/claude|anthropic|sonnet/i)
  })

  test("a finding left to a person can be sent again; without write access there are no buttons", async () => {
    const fixes = [reportFix({ pull: null, outcomes: [{ findingId: "f1", status: "human", note: "Pick the retention policy." }] })]
    useApi({
      "GET /me": { body: { user: USER } },
      "GET /repos/brujulalatam/dashboard/reports/r1": { body: { report: report(), anchor: "verified", fixes } },
      "GET /repos": { body: REPOS },
    })
    const { html } = await render(ReportPage, path, { cookies: SIGNED_IN, params })
    expect(html).toContain(es["cr.fix.outcome.human"])
    expect(html).toContain("Pick the retention policy.")
    expect(html).toContain(es["cr.fixes.noPull"])
    expect(html).toContain('name="findingId" value="f1"')
    expect(html).toContain(es["cr.tryAgain"])

    useApi({
      "GET /me": { body: { user: USER } },
      "GET /repos/brujulalatam/dashboard/reports/r1": { body: { report: report(), anchor: "verified", fixes } },
      "GET /repos": { body: { ...REPOS, repos: REPOS.repos.map((repo) => ({ ...repo, canWrite: false })) } },
    })
    const readOnly = await render(ReportPage, path, { cookies: SIGNED_IN, params })
    expect(readOnly.html).toContain("Pick the retention policy.")
    expect(readOnly.html).not.toContain("/fixes\"")
  })

  test("a missing report is a 404", async () => {
    useApi({
      "GET /me": { body: { user: USER } },
      "GET /repos/brujulalatam/dashboard/reports/r1": { status: 404, body: { error: "not-found" } },
    })
    const { response } = await render(ReportPage, path, { cookies: SIGNED_IN, params })
    expect(response.status).toBe(404)
  })
})
