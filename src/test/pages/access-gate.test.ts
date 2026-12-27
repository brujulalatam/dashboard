// @vitest-environment node

/** The screens that run agents: GitHub and the waitlist first, a wallet only where something is charged. */

import { createHmac } from "node:crypto"
import DebatePage from "@/pages/debate.astro"
import DeployPage from "@/pages/deploy.astro"
import DisputesPage from "@/pages/disputes.astro"
import HirePage from "@/pages/hire.astro"
import KnowledgePage from "@/pages/knowledge.astro"
import PmPage from "@/pages/pm.astro"
import { CODE_REVIEW_COOKIE } from "@/lib/code-review-session"
import { es } from "@/lib/i18n/es"
import { SESSION_COOKIE } from "@/lib/session"
import { ok, refusal } from "@/test/answers"
import { astroContainer, dashboardRequest, setCookies } from "@/test/astro-container"
import { USER } from "@/test/code-review-fixtures"

/** Off, `/debate` is the screen of the previous escrow, which has to stay as closed as the others. */
const provider = vi.hoisted(() => ({ trustlessWork: false }))
vi.mock("@/lib/payments/provider", () => provider)

const SECRET = "s".repeat(40)
const WALLET = "GTESTWALLET234567ABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABC"
const GITHUB = { [CODE_REVIEW_COOKIE]: "github-session" }
const PAYING = { "/hire": HirePage, "/debate": DebatePage, "/deploy": DeployPage, "/knowledge": KnowledgePage }
const SCREENS = { "/pm": PmPage, ...PAYING }
const PAGES = { ...SCREENS, "/disputes": DisputesPage }

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url")
const head = `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: WALLET, exp: Math.floor(Date.now() / 1000) + 3600 })}`
const WALLET_TOKEN = `${head}.${createHmac("sha256", SECRET).update(head).digest("base64url")}`

let me: () => Response
let link: () => Response
let calls: { url: string; init: RequestInit }[]

const standing = (status: string) => () => ok({ user: USER, access: { status, admin: false, pending: 0 } })

beforeEach(() => {
  provider.trustlessWork = false
  vi.stubEnv("SESSION_TOKEN_SECRET", SECRET)
  vi.stubEnv("API_INTERNAL_URL", "http://api.internal")
  me = standing("approved")
  link = () => ok({ wallet: WALLET })
  calls = []
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init })
    return String(url).endsWith("/me") ? me() : link()
  }))
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function open(path: string, cookies: Record<string, string> = {}) {
  const container = await astroContainer()
  const response = await container.renderToResponse(PAGES[path.split("?")[0] as keyof typeof PAGES] as never, {
    request: dashboardRequest(path, { cookies }),
    partial: false,
  })
  return { response, html: response.status === 200 ? await response.text() : "" }
}

describe.each(Object.keys(SCREENS))("%s", (path) => {
  test("signed out of GitHub: the sign-in, even with a wallet, and no API call", async () => {
    const { html } = await open(path, { [SESSION_COOKIE]: WALLET_TOKEN })
    expect(html).toContain(es["access.signInTitle"])
    expect(html).toContain(`href="/code-review/auth/start?returnTo=${encodeURIComponent(path)}"`)
    expect(calls).toHaveLength(0)
  })

  test("on the waitlist, refused, or not checked: closed, and the wallet is not linked", async () => {
    const cookies = { ...GITHUB, [SESSION_COOKIE]: WALLET_TOKEN }
    me = standing("pending")
    expect((await open(path, cookies)).html).toContain(es["access.pendingTitle"])
    me = standing("blocked")
    expect((await open(path, cookies)).html).toContain(es["access.blockedTitle"])
    me = () => new Response("down", { status: 500 })
    expect((await open(path, cookies)).html).toContain(es["access.unavailableTitle"])
    expect(calls.every((call) => call.url.endsWith("/me"))).toBe(true)
  })

  test("a GitHub session that ended is dropped", async () => {
    me = () => refusal(401, "github_session_required")
    const { response, html } = await open(path, GITHUB)
    expect(html).toContain(es["access.signInTitle"])
    expect(setCookies(response)[CODE_REVIEW_COOKIE]).toMatch(/Max-Age=0/i)
  })
})

test("/pm opens for an approved person without a wallet, and asks for none", async () => {
  const { response, html } = await open("/pm", GITHUB)
  expect(response.status).toBe(200)
  expect(html).not.toContain(es["access.signInTitle"])
  expect(html).not.toContain(es["shell.guestConnect"])
  expect(calls).toHaveLength(1)
})

describe("with Trustless Work", () => {
  beforeEach(() => {
    provider.trustlessWork = true
  })

  test("/debate goes to hire that agent, where the gate is", async () => {
    const { response } = await open("/debate", GITHUB)
    expect(response.status).toBe(307)
    expect(response.headers.get("location")).toBe("/hire?agent=adr-debate")
    expect((await open("/hire?agent=adr-debate")).html).toContain(es["access.signInTitle"])
  })

  test("/disputes asks a visitor for the GitHub sign-in and stays out of search engines", async () => {
    const { html } = await open("/disputes")
    expect(html).toContain(es["access.signInTitle"])
    expect(html).toMatch(/<meta name="robots" content="noindex/)
  })
})

describe.each(Object.keys(PAYING))("%s, approved", (path) => {
  test("without a wallet: to the wallet sign-in and back", async () => {
    const { response } = await open(`${path}?agent=x`, GITHUB)
    expect(response.status).toBe(307)
    expect(response.headers.get("location")).toBe(`/login?returnTo=${encodeURIComponent(`${path}?agent=x`)}`)
  })

  test("with a wallet: links it to the person and opens", async () => {
    const cookies = { ...GITHUB, [SESSION_COOKIE]: WALLET_TOKEN }
    const { response, html } = await open(path, cookies)
    expect(response.status).toBe(200)
    expect(html).not.toContain(es["access.unavailableTitle"])
    expect(calls[1]).toMatchObject({
      url: `http://api.internal/api/v2/wallets/${WALLET}`,
      init: { method: "PUT", headers: { Authorization: "Bearer github-session" }, body: JSON.stringify({ wallet_token: WALLET_TOKEN }) },
    })

    link = () => new Response("down", { status: 502 })
    expect((await open(path, cookies)).html).toContain(es["access.unavailableTitle"])
  })
})
