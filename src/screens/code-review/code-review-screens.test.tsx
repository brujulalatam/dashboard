/**
 * The code review screens in the browser: they load their data in parallel
 * from `/api/code-review`, show a skeleton meanwhile, and keep a report live
 * while it is written or fixed.
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { CodeReviewAccess } from "@/screens/code-review/access"
import { CodeReviewHome } from "@/screens/code-review/home"
import { CodeReviewRepository } from "@/screens/code-review/repository"
import { CodeReviewReport, FIX_POLL_MS, REPORT_POLL_MS } from "@/screens/code-review/report"
import { es } from "@/lib/i18n/es"
import { APPROVED, REPOS, USER, accessPerson, browserFetch, pullStatus, report, reportFix, repositoryView } from "@/test/code-review-fixtures"

const replace = vi.fn()
vi.mock("@/lib/navigation", async (original) => ({
  ...(await original<typeof import("@/lib/navigation")>()),
  useRouter: () => ({ push: vi.fn(), replace }),
}))

const ME = { body: { user: USER, access: APPROVED, csrf: "csrf-value" } }
const REPO = { owner: "brujulalatam", repo: "dashboard" }
const REPORT_PATH = "GET /repos/brujulalatam/dashboard/reports/r1"

function useApi(routes: Parameters<typeof browserFetch>[0]) {
  const api = browserFetch(routes)
  vi.stubGlobal("fetch", vi.fn(api.fetch))
  return api
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  replace.mockClear()
})

describe("home", () => {
  test("asks for the account and the repositories at once, with a skeleton meanwhile", async () => {
    const pending: Array<() => void> = []
    const api = browserFetch({ "GET /me": ME, "GET /repos": { body: REPOS } })
    // Each answer waits until both requests were sent: a screen asking one after the other never loads.
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((resolve) => {
        pending.push(() => void api.fetch(input, init).then(resolve))
        if (pending.length === 2) pending.forEach((answer) => answer())
      }),
    )
    const { container } = render(<CodeReviewHome signedIn notice={null} path="/code-review" />)
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()

    expect(await screen.findByText("brujulalatam/notes")).toBeInTheDocument()
    expect(api.calls.map((call) => call.path).sort()).toEqual(["/me", "/repos"])
    expect(container.querySelector('a[href="/code-review/brujulalatam/dashboard"]')).not.toBeNull()
    expect(screen.getByText(es["cr.readOnly"], { selector: ".tag" })).toBeInTheDocument()
    expect(container.querySelector(`a[href="${REPOS.installUrl}"]`)).not.toBeNull()
    expect(container.querySelector('form[action="/code-review/logout"] input[value="csrf-value"]')).not.toBeNull()
    expect(container.innerHTML).not.toMatch(/claude|anthropic|sonnet|opus|haiku/i)
  })

  test("permission filters combine with search and reset together", async () => {
    useApi({ "GET /me": ME, "GET /repos": { body: REPOS } })
    render(<CodeReviewHome signedIn notice={null} path="/code-review" />)
    const search = await screen.findByRole("searchbox")
    fireEvent.change(search, { target: { value: " NOTES " } })
    expect(screen.queryByText("brujulalatam/dashboard")).toBeNull()
    expect(screen.getByText("brujulalatam/notes")).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: es["cr.directory.write"] + " 0" }))
    expect(screen.getByText(es["cr.directory.empty"])).toBeVisible()
    fireEvent.click(screen.getByText(es["cr.directory.reset"]))
    expect(search).toHaveValue("")
    expect(screen.getByText("brujulalatam/dashboard")).toBeVisible()
  })

  test("signed out asks for nothing and shows the sign-in", () => {
    const api = useApi({})
    render(<CodeReviewHome signedIn={false} notice={null} path="/code-review" />)
    expect(screen.getByText(es["cr.signIn"], { exact: false })).toBeInTheDocument()
    expect(api.calls).toHaveLength(0)
  })

  test("an ended session asks to sign in again", async () => {
    useApi({ "GET /me": { status: 401, body: { error: "unauthorized" } }, "GET /repos": { status: 401, body: { error: "unauthorized" } } })
    render(<CodeReviewHome signedIn notice={null} path="/code-review" />)
    expect(await screen.findByText(es["cr.notice.session-ended"])).toBeInTheDocument()
    expect(screen.getByText(es["cr.signIn"], { exact: false })).toBeInTheDocument()
  })

  test("an outage is an error with a retry; GitHub being down is named", async () => {
    const api = useApi({ "GET /me": ME, "GET /repos": { status: 502, body: { error: "github-unavailable" } } })
    render(<CodeReviewHome signedIn notice={null} path="/code-review" />)
    expect(await screen.findByText(es["cr.loadError"])).toBeInTheDocument()
    expect(screen.getByText(es["cr.notice.github-unavailable"])).toBeInTheDocument()

    vi.stubGlobal("fetch", browserFetch({ "GET /me": ME, "GET /repos": { body: REPOS } }).fetch)
    await act(async () => screen.getByRole("button", { name: es["common.retry"] }).click())
    expect(await screen.findByText("brujulalatam/notes")).toBeInTheDocument()
    expect(api.calls).toHaveLength(2)
  })
})

describe("waitlist", () => {
  const NOT_APPROVED = { status: 403, body: { error: "not-approved" } }
  const me = (access: Partial<typeof APPROVED>) => ({ body: { user: USER, access: { ...APPROVED, ...access }, csrf: "csrf-value" } })

  test("someone waiting is told so, and gets in once approved", async () => {
    useApi({ "GET /me": me({ status: "pending" }), "GET /repos": NOT_APPROVED })
    const { container } = render(<CodeReviewHome signedIn notice={null} path="/code-review" />)
    expect(await screen.findByText(es["access.pendingTitle"])).toBeInTheDocument()
    expect(container.querySelector('form[action="/code-review/logout"]')).not.toBeNull()
    expect(container.querySelector('a[href="/code-review/access"]')).toBeNull()

    useApi({ "GET /me": ME, "GET /repos": { body: REPOS } })
    await act(async () => screen.getByRole("button", { name: es["access.check"] }).click())
    expect(await screen.findByText("brujulalatam/notes")).toBeInTheDocument()
  })

  test("a blocked account is told it has no access", async () => {
    useApi({ "GET /me": me({ status: "blocked" }), "GET /repos": NOT_APPROVED })
    render(<CodeReviewHome signedIn notice={null} path="/code-review" />)
    expect(await screen.findByText(es["access.blockedTitle"])).toBeInTheDocument()
  })

  test("a repository link sends someone waiting to the waitlist message", async () => {
    useApi({ "GET /me": me({ status: "pending" }), "GET /repos/brujulalatam/dashboard": NOT_APPROVED })
    render(<CodeReviewRepository {...REPO} signedIn notice={null} path="/x" />)
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/code-review"))
  })

  test("an admin sees how many wait, and decides on each person", async () => {
    useApi({ "GET /me": me({ admin: true, pending: 1 }), "GET /repos": { body: REPOS } })
    const home = render(<CodeReviewHome signedIn notice={null} path="/code-review" />)
    expect(await screen.findByText(es["cr.access.linkPending"].replace("{count}", "1"), { exact: false })).toHaveAttribute("href", "/code-review/access")
    home.unmount()

    const people = [accessPerson(9, "ana", { installations: ["acme"] }), accessPerson(10, "beto", { status: "approved", decidedAt: "2026-12-21T13:00:00.000Z", decidedBy: "octocat" })]
    useApi({ "GET /me": me({ admin: true, pending: 1 }), "GET /access": { body: { people } } })
    const { container } = render(<CodeReviewAccess signedIn notice={null} path="/code-review/access" />)
    expect(await screen.findByText(/acme/)).toBeInTheDocument()
    const offered = (id: number) =>
      [...container.querySelectorAll(`form[action="/code-review/access/${id}"] input[name="status"]`)].map((input) => input.getAttribute("value"))
    expect(offered(9)).toEqual(["approved", "blocked"])
    expect(offered(10)).toEqual(["blocked"])
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ACME" } })
    expect(offered(9)).toEqual(["approved", "blocked"])
    expect(offered(10)).toEqual([])
    expect(screen.queryByText(es["cr.access.nobodyWaiting"])).toBeNull()
  })

  test("the access page sends anyone else away", async () => {
    useApi({ "GET /me": ME, "GET /access": { status: 403, body: { error: "forbidden" } } })
    render(<CodeReviewAccess signedIn notice={null} path="/code-review/access" />)
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/code-review"))
  })
})

describe("repository", () => {
  test("pull requests with Lyzard's status, the project form and the reports", async () => {
    const view = repositoryView()
    view.pulls = [...view.pulls, { ...view.pulls[0], number: 13, lyzard: pullStatus({ reviewingSha: "bbbbbbb" }) }]
    useApi({ "GET /me": ME, "GET /repos/brujulalatam/dashboard": { body: view } })
    const { container } = render(<CodeReviewRepository {...REPO} signedIn notice={null} path="/code-review/brujulalatam/dashboard" />)

    expect(await screen.findByText(es["cr.pull.verdict.request_changes"])).toBeInTheDocument()
    expect(container.innerHTML).toContain("#12")
    expect(screen.getAllByText(es["cr.draft"]).length).toBeGreaterThan(0)
    expect(screen.getByText(es["cr.pull.reviewing"])).toBeInTheDocument()
    expect(container.querySelector('a[href="https://github.com/brujulalatam/dashboard/pull/12#issuecomment-99"]')).not.toBeNull()
    expect(container.querySelector('form[action="/code-review/brujulalatam/dashboard/pulls/12/review"]')).not.toBeNull()
    expect(container.querySelector('form[action="/code-review/brujulalatam/dashboard/projects"] option[value="dev"]')).not.toBeNull()
    expect(container.querySelector('a[href="/code-review/brujulalatam/dashboard/reports/r1"]')).not.toBeNull()
  })

  test("without write access there are no forms", async () => {
    useApi({ "GET /me": ME, "GET /repos/brujulalatam/dashboard": { body: repositoryView({ repo: { ...REPOS.repos[0], canWrite: false } }) } })
    const { container } = render(<CodeReviewRepository {...REPO} signedIn notice={null} path="/x" />)
    expect(await screen.findByText(es["cr.needsWrite"])).toBeInTheDocument()
    expect(container.querySelector("form[action$='/projects'], form[action$='/review']")).toBeNull()
  })

  test("a repository the person cannot see goes back to the list", async () => {
    useApi({ "GET /me": ME, "GET /repos/brujulalatam/dashboard": { status: 404, body: { error: "not-found" } } })
    render(<CodeReviewRepository {...REPO} signedIn notice={null} path="/x" />)
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/code-review?notice=not-found"))
  })
})

describe("report", () => {
  const props = { ...REPO, id: "r1", signedIn: true, notice: null, path: "/code-review/brujulalatam/dashboard/reports/r1" }

  test("a finished report: findings by severity, escaped text and the Stellar record", async () => {
    useApi({ "GET /me": ME, [REPORT_PATH]: { body: { report: report(), anchor: "verified" } }, "GET /repos": { body: REPOS } })
    const { container } = render(<CodeReviewReport {...props} />)

    expect((await screen.findAllByText(es["cr.severity.major"], { exact: false })).length).toBeGreaterThan(0)
    expect(container.innerHTML).toContain("<strong>overall</strong>")
    expect(container.innerHTML).not.toContain("<script>alert(1)</script>")
    expect(container.querySelector('a[href="https://github.com/brujulalatam/dashboard/blob/0123456789abcdef0123456789abcdef01234567/src/lib/session.ts#L10-L14"]')).not.toBeNull()
    expect(container.querySelector(`a[href="https://stellar.expert/explorer/testnet/tx/${"a".repeat(64)}"]`)).not.toBeNull()
    expect(container.querySelector('input[name="findingId"][value="f1"]')).not.toBeNull()
    expect(screen.getByText(es["cr.fix.all"].replace("{count}", "2"))).toBeInTheDocument()
    expect(container.innerHTML).not.toMatch(/claude|anthropic|sonnet/i)
  })

  test("a report being written stays live and shows its findings when done", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let current = report({ status: "running", result: null, progress: { step: "part", part: 2, parts: 5 } })
    const api = useApi({ "GET /me": ME, [REPORT_PATH]: () => ({ body: { report: current, anchor: null } }), "GET /repos": { body: REPOS } })
    render(<CodeReviewReport {...props} />)

    expect(await screen.findByText(es["cr.progress.part"].replace("{part}", "2").replace("{parts}", "5"))).toBeInTheDocument()
    expect(screen.getByText(es["cr.live"])).toBeInTheDocument()
    current = report()
    await act(async () => vi.advanceTimersByTimeAsync(REPORT_POLL_MS))
    expect(await screen.findByText(es["cr.findingsTitle"])).toBeInTheDocument()
    // Only the report is asked for again, not the account or the repositories.
    expect(api.calls.filter((call) => call.path === "/me")).toHaveLength(1)
    expect(api.calls.filter((call) => call.path === "/repos/brujulalatam/dashboard/reports/r1")).toHaveLength(2)
  })

  test("a running fix shows how far it is, and each finding as soon as it is fixed", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let fixes = [
      reportFix({
        id: "x1",
        scope: "all",
        status: "running",
        pull: null,
        findingIds: ["f1", "f2"],
        outcomes: [{ findingId: "f1", status: "fixed", note: "Uses `timingSafeEqual`" }],
        progress: { part: 1, parts: 2 },
      }),
    ]
    const api = useApi({ "GET /me": ME, [REPORT_PATH]: () => ({ body: { report: report(), anchor: "verified", fixes } }), "GET /repos": { body: REPOS } })
    const { container } = render(<CodeReviewReport {...props} />)

    expect(await screen.findByText(es["cr.fix.fixedPending"])).toBeInTheDocument()
    expect(screen.getByText(es["cr.fix.fixing"])).toBeInTheDocument()
    expect(container.querySelector('[role="progressbar"][aria-valuenow="50"]')).not.toBeNull()
    expect(container.textContent).toContain(es["cr.fixes.reportProgress"].replace("{fixed}", "1").replace("{total}", "2"))
    expect(container.querySelector('input[name="findingId"]')).toBeNull()

    fixes = [{ ...fixes[0], status: "done", pull: { number: 31, url: "https://github.com/brujulalatam/dashboard/pull/31", branch: "lyzard/fix-r1" }, outcomes: [...fixes[0].outcomes, { findingId: "f2", status: "fixed", note: "" }] }]
    await act(async () => vi.advanceTimersByTimeAsync(FIX_POLL_MS))
    expect(await screen.findAllByText(es["cr.fix.fixedIn"].replace("{number}", "31"), { exact: false })).toHaveLength(2)
    expect(container.textContent).toContain(es["cr.fixes.reportProgress"].replace("{fixed}", "2").replace("{total}", "2"))
    // Done: no more reads.
    const reads = api.calls.length
    await act(async () => vi.advanceTimersByTimeAsync(FIX_POLL_MS * 3))
    expect(api.calls).toHaveLength(reads)
  })

  test("a failed report offers to try again to someone who can write", async () => {
    const failed = report({ status: "failed", result: null, error: "The branch could not be read." })
    useApi({ "GET /me": ME, [REPORT_PATH]: { body: { report: failed, anchor: null } }, "GET /repos": { body: REPOS } })
    const { container } = render(<CodeReviewReport {...props} />)
    expect(await screen.findByText("The branch could not be read.")).toBeInTheDocument()
    expect(container.querySelector('input[name="branch"][value="main"]')).not.toBeNull()
  })

  test("a change to apply by hand shows as a code block with a button that copies it", async () => {
    const diff = "--- a/.github/workflows/ci.yml\n+++ b/.github/workflows/ci.yml\n@@ -1,2 +1,4 @@\n on: push\n+permissions:\n+  contents: read\n jobs:"
    const note = `GitHub refused the workflow change.\n\nThe change, to apply by hand:\n\n\`\`\`diff\n${diff}\n\`\`\``
    const fixes = [reportFix({ pull: null, outcomes: [{ findingId: "f1", status: "human", note }] })]
    useApi({ "GET /me": ME, [REPORT_PATH]: { body: { report: report(), anchor: "verified", fixes } }, "GET /repos": { body: REPOS } })
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
    const { container } = render(<CodeReviewReport {...props} />)
    await screen.findByText(es["cr.rv.state.decision"])
    fireEvent.click(container.querySelector("#finding-f1 button[aria-expanded]")!)
    const copy = await screen.findByRole("button", { name: es["cr.fix.copyDiff"] })
    expect(container.querySelector(".cr-fix-note pre code")?.textContent).toContain("+permissions:")
    expect(screen.getByText("GitHub refused the workflow change.")).toBeInTheDocument()
    await act(async () => fireEvent.click(copy))
    expect(writeText).toHaveBeenCalledWith(`${diff}\n`)
    expect(await screen.findByRole("button", { name: es["cr.fix.copied"] })).toBeInTheDocument()
  })

  test("a finding left to a person can be sent again; without write access there are no buttons", async () => {
    const fixes = [reportFix({ pull: null, outcomes: [{ findingId: "f1", status: "human", note: "Pick the retention policy." }] })]
    useApi({ "GET /me": ME, [REPORT_PATH]: { body: { report: report(), anchor: "mismatch", fixes } }, "GET /repos": { body: REPOS } })
    const first = render(<CodeReviewReport {...props} />)
    expect(await screen.findByText("Pick the retention policy.")).toBeInTheDocument()
    expect(screen.getByText(es["cr.anchor.mismatch"])).toBeInTheDocument()
    expect(first.container.querySelector('input[name="findingId"][value="f1"]')).not.toBeNull()
    first.unmount()

    useApi({
      "GET /me": ME,
      [REPORT_PATH]: { body: { report: report(), anchor: "verified", fixes } },
      "GET /repos": { body: { ...REPOS, repos: REPOS.repos.map((repo) => ({ ...repo, canWrite: false })) } },
    })
    const readOnly = render(<CodeReviewReport {...props} />)
    expect(await screen.findByText("Pick the retention policy.")).toBeInTheDocument()
    expect(readOnly.container.querySelector("form[action$='/fixes']")).toBeNull()
  })

  test("a finding left to a person offers its options and its prepared change to pick", async () => {
    const options = [
      { title: "Pin the images by `digest`", detail: "Exact; Dependabot updates them." },
      { title: "Keep tags <b>bold</b>", detail: "" },
    ]
    const diff = "--- a/Dockerfile\n+++ b/Dockerfile\n@@ -1 +1 @@\n-FROM node:22 <x>\n+FROM node:22@sha256:abc"
    const change = { diff, edits: [{ path: "Dockerfile", find: "FROM node:22", replace: "FROM node:22@sha256:abc" }] }
    const fixes = [reportFix({ pull: null, outcomes: [{ findingId: "f1", status: "human", note: "A person decides.", options, change }] })]
    useApi({ "GET /me": ME, [REPORT_PATH]: { body: { report: report(), anchor: "verified", fixes } }, "GET /repos": { body: REPOS } })
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
    const { container } = render(<CodeReviewReport {...props} />)

    await screen.findByText(es["cr.rv.state.decision"])
    fireEvent.click(container.querySelector("#finding-f1 button[aria-expanded]")!)
    const second = await screen.findByRole("button", { name: es["cr.fix.options.pick"].replace("{number}", "2") })
    const form = second.closest("form")!
    expect(form.getAttribute("action")).toMatch(/\/reports\/r1\/fixes$/)
    const fromFix = fixes[0]!.id
    expect(Object.fromEntries(new FormData(form))).toEqual({ _csrf: "csrf-value", findingId: "f1", fromFix, option: "2" })
    expect(container.querySelector(".cr-fix-options")?.innerHTML).toContain("<code>digest</code>")
    expect(container.innerHTML).not.toContain("<b>bold</b>")

    // The diff is shown as it is, escaped, never through Markdown.
    expect(container.querySelector(".cr-change pre code")?.textContent).toBe(`${diff}\n`)
    expect(container.innerHTML).toContain("FROM node:22 &lt;x&gt;")
    const apply = screen.getByRole("button", { name: es["cr.fix.change.apply"] })
    expect(Object.fromEntries(new FormData(apply.closest("form")!))).toEqual({ _csrf: "csrf-value", findingId: "f1", fromFix, apply: "1" })
    await act(async () => fireEvent.click(screen.getByRole("button", { name: es["cr.fix.copyDiff"] })))
    expect(writeText).toHaveBeenCalledWith(`${diff}\n`)
  })

  test("without write access the options are listed to read and the change has no apply button", async () => {
    const options = [{ title: "Pin by digest", detail: "Exact." }]
    const change = { diff: "-a\n+b", edits: [{ path: "Dockerfile", find: "a", replace: "b" }] }
    const fixes = [reportFix({ pull: null, outcomes: [{ findingId: "f1", status: "human", note: "A person decides.", options, change }] })]
    useApi({
      "GET /me": ME,
      [REPORT_PATH]: { body: { report: report(), anchor: "verified", fixes } },
      "GET /repos": { body: { ...REPOS, repos: REPOS.repos.map((repo) => ({ ...repo, canWrite: false })) } },
    })
    const { container } = render(<CodeReviewReport {...props} />)
    await screen.findByText(es["cr.rv.state.decision"])
    fireEvent.click(container.querySelector("#finding-f1 button[aria-expanded]")!)
    expect(await screen.findByText("Pin by digest")).toBeInTheDocument()
    expect(container.querySelector("form[action$='/fixes']")).toBeNull()
    expect(screen.queryByRole("button", { name: es["cr.fix.change.apply"] })).toBeNull()
    expect(screen.getByRole("button", { name: es["cr.fix.copyDiff"] })).toBeInTheDocument()
  })

  test("a fix of a picked option says which one it applies", async () => {
    const fixes = [
      reportFix({ id: "x2", status: "running", pull: null, outcomes: [], findingIds: ["f1"], choice: { kind: "option", number: 2, title: "Pin by **tag**", detail: "" } }),
    ]
    useApi({ "GET /me": ME, [REPORT_PATH]: { body: { report: report(), anchor: "verified", fixes } }, "GET /repos": { body: REPOS } })
    const { container } = render(<CodeReviewReport {...props} />)
    fireEvent.click(await screen.findByRole("button", { name: es["cr.rv.tab.running"] + " 1" }))
    fireEvent.click(container.querySelector("#finding-f1 button[aria-expanded]")!)
    expect(await screen.findByText(es["cr.fix.applyingOption"].replace("{number}", "2"), { exact: false })).toBeInTheDocument()
    expect(container.innerHTML).toContain("Pin by <strong>tag</strong>")
  })

  test("pending decisions come first and filtering does not narrow the bulk action", async () => {
    const fixes = [reportFix({ pull: null, findingIds: ["f1", "f2"], outcomes: [
      { findingId: "f1", status: "not-a-problem", note: "Expected." },
      { findingId: "f2", status: "human", note: "Pick a policy." },
    ] })]
    useApi({ "GET /me": ME, [REPORT_PATH]: { body: { report: report(), anchor: "verified", fixes } }, "GET /repos": { body: REPOS } })
    const { container } = render(<CodeReviewReport {...props} />)
    const search = await screen.findByRole("searchbox")
    expect(container.querySelector("#finding-f1")).toBeNull()
    expect(container.querySelector("#detail-f2")).not.toBeVisible()
    expect(screen.getByText(es["cr.fix.all"].replace("{count}", "2"))).toBeInTheDocument()
    fireEvent.change(search, {target: {value: "sin coincidencias"}})
    fireEvent.click(screen.getByText(es["cr.rv.show"]))
    expect(container.querySelectorAll(".rv-card")).toHaveLength(2)
    fireEvent.change(search, {target: {value: "LONG LÍNE"}})
    expect(container.querySelector("#finding-f2")).toBeInTheDocument()
    expect(container.querySelector("#finding-f1")).toBeNull()
    fireEvent.click(screen.getByText(es["cr.rv.clear"]))
    fireEvent.click(screen.getByText(es["cr.rv.filters"]))
    fireEvent.change(screen.getByLabelText(es["cr.rv.status"]), {target: {value: "dismissed"}})
    expect(container.querySelector("#finding-f1")).toBeInTheDocument()
    expect(container.querySelector("#finding-f2")).toBeNull()
    expect(screen.getByLabelText(es["cr.rv.difficulty"])).toBeDisabled()
  })

  test("returning to an individual fix reveals its PR even with pending findings", async () => {
    window.history.replaceState(null, "", "#finding-f1")
    try {
      useApi({ "GET /me": ME, [REPORT_PATH]: { body: { report: report(), anchor: "verified", fixes: [reportFix()] } }, "GET /repos": { body: REPOS } })
      const {container} = render(<CodeReviewReport {...props} />)
      expect(await screen.findByText(es["cr.rv.state.proposal"])).toBeVisible()
      expect(container.querySelector("#detail-f1")).toBeVisible()
      expect(container.querySelector("#detail-f1 a.cr-link")).toBeVisible()
    } finally {
      window.history.replaceState(null, "", "/")
    }
  })

  test("the bulk fix return link opens history and keeps the initial recommendations separate", async () => {
    window.history.replaceState(null, "", "#fixes")
    try {
      useApi({ "GET /me": ME, [REPORT_PATH]: { body: { report: report(), anchor: "verified", fixes: [reportFix()] } }, "GET /repos": { body: REPOS } })
      const {container} = render(<CodeReviewReport {...props} />)
      await screen.findByText(es["cr.rv.original"])
      await waitFor(() => expect(container.querySelector("#fixes")).toHaveAttribute("open"))
      expect(screen.getByText(es["cr.rv.original"]).closest("details")).not.toHaveAttribute("open")
    } finally {
      window.history.replaceState(null, "", "/")
    }
  })

  test("run filters retain the original order and the PR link without counting decisions as open tasks", async () => {
    const fixes = [
      reportFix({ id: "later", pull: null, outcomes: [{ findingId: "f2", status: "human", note: "Choose a policy" }], findingIds: ["f2"] }),
      reportFix(),
    ]
    useApi({ "GET /me": ME, [REPORT_PATH]: { body: { report: report(), anchor: "verified", fixes } }, "GET /repos": { body: REPOS } })
    const { container } = render(<CodeReviewReport {...props} />)
    fireEvent.click(await screen.findByText(es["cr.rv.history"]))
    const log = container.querySelector("#fixes")!
    expect(log.querySelectorAll("li")).toHaveLength(2)
    fireEvent.click(log.querySelectorAll("button")[1]!)
    expect(log.querySelectorAll("li")).toHaveLength(1)
    expect(log.querySelector(".rv-index")).toHaveTextContent("01")
    expect(log.querySelector("a")).toHaveAttribute("href", fixes[1]!.pull!.url)
    fireEvent.click(log.querySelectorAll("button")[2]!)
    expect(log.querySelector(".rv-index")).toHaveTextContent("02")
    expect(log.querySelector("a")).toBeNull()
    fireEvent.click(log.querySelectorAll("button")[3]!)
    expect(screen.getByText(es["cr.rv.run.empty"])).toBeInTheDocument()
  })

  test("the original review keeps evidence visible while switching sections", async () => {
    useApi({ "GET /me": ME, [REPORT_PATH]: { body: { report: report(), anchor: "verified" } }, "GET /repos": { body: REPOS } })
    const { container } = render(<CodeReviewReport {...props} />)
    fireEvent.click(await screen.findByText(es["cr.rv.original"]))
    const panel = container.querySelector("#technical")!
    expect(panel.querySelector("progress")).toHaveAttribute("value", "40")
    expect(panel.querySelector("progress")).toHaveAttribute("max", "42")
    fireEvent.click(screen.getByText(es["cr.rv.recommendations"]))
    expect(screen.getByText("Rotate the secret")).toBeVisible()
    fireEvent.click(screen.getByText(es["cr.architecture"]))
    expect(screen.getByText("Astro pages over a typed client.")).toBeVisible()
    fireEvent.click(screen.getByText(es["cr.strengths"]))
    expect(screen.getByText("Typed client")).toBeVisible()
    expect(panel.querySelectorAll("a")).toHaveLength(2)
    expect(screen.getByText(es["cr.rv.verified"])).toBeVisible()
  })

  test("a missing report says so", async () => {
    useApi({ "GET /me": ME, [REPORT_PATH]: { status: 404, body: { error: "not-found" } }, "GET /repos": { body: REPOS } })
    render(<CodeReviewReport {...props} />)
    expect(await screen.findByText(es["notFound.title"])).toBeInTheDocument()
  })
})
