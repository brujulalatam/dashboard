// @vitest-environment node

/** The admin routes for disputes: the GitHub session stays on this server, and only our own pages may use it. */

import * as Decision from "@/pages/api/disputes/[id]/decision"
import * as Disputes from "@/pages/api/disputes"
import { CODE_REVIEW_COOKIE } from "@/lib/code-review-session"
import { ok, page, refusal } from "@/test/answers"
import { astroContainer, dashboardRequest } from "@/test/astro-container"

const upstream = vi.fn()

beforeEach(() => {
  vi.stubEnv("API_INTERNAL_URL", "http://api.internal")
  upstream.mockReset().mockResolvedValue(ok(page([])))
  vi.stubGlobal("fetch", upstream)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const cookies = { [CODE_REVIEW_COOKIE]: "github-session" }
const sameSite = { "sec-fetch-site": "same-origin" }

async function call(module: object, request: Request, params?: Record<string, string>) {
  const container = await astroContainer()
  return container.renderToResponse(module as never, { routeType: "endpoint", request, params })
}

test("the list goes to the API with the session as its Bearer", async () => {
  const response = await call(Disputes, dashboardRequest("/api/disputes", { cookies, headers: sameSite }))
  expect(response.status).toBe(200)
  const [url, init] = upstream.mock.lastCall!
  expect(url).toBe("http://api.internal/api/v2/disputes?limit=100")
  expect(init.headers.Authorization).toBe("Bearer github-session")
})

test("a decision keeps its body and the API's own refusal", async () => {
  upstream.mockResolvedValue(refusal(403, "admin_required"))
  const body = JSON.stringify({ client_amount_usdc: "0.2", note: "x" })
  const request = new Request("http://localhost:3002/api/disputes/pay-1/decision", {
    method: "POST",
    body,
    headers: { ...sameSite, cookie: `${CODE_REVIEW_COOKIE}=github-session` },
  })
  const response = await call(Decision, request, { id: "pay-1" })
  expect(await response.json()).toMatchObject({ status: 403, code: "admin_required" })
  const [url, init] = upstream.mock.lastCall!
  expect(url).toBe("http://api.internal/api/v2/disputes/pay-1/decision")
  expect(init.body).toBe(body)
})

test("another site, or nobody signed in, never reaches the API", async () => {
  const crossSite = dashboardRequest("/api/disputes", { cookies, headers: { "sec-fetch-site": "cross-site" } })
  expect((await call(Disputes, crossSite)).status).toBe(403)
  expect((await call(Disputes, dashboardRequest("/api/disputes", { headers: sameSite }))).status).toBe(401)
  expect(upstream).not.toHaveBeenCalled()
})

test("an API that does not answer is a 502", async () => {
  upstream.mockRejectedValue(new Error("down"))
  const response = await call(Disputes, dashboardRequest("/api/disputes", { cookies, headers: sameSite }))
  expect(response.status).toBe(502)
})
