// @vitest-environment node

/**
 * The marketplace side of the server: the session cookie, the profile and
 * planner routes that forward to the API, plus the wall in front of the
 * screens that spend money.
 */

import { createHmac } from "node:crypto"
import * as Session from "@/pages/api/session"
import * as SessionRefresh from "@/pages/api/session/refresh"
import * as Profile from "@/pages/api/profile"
import * as Plans from "@/pages/api/plans"
import * as Revisions from "@/pages/api/plans/revisions"
import { requireAppSession } from "@/lib/app-session"
import { CODE_REVIEW_COOKIE } from "@/lib/code-review-session"
import { REFRESH_COOKIE, SESSION_COOKIE } from "@/lib/session"
import { isPageLoad } from "@/lib/session-renewal"
import { isProtected, loginRedirect } from "@/middleware"
import { ok, refusal } from "@/test/answers"
import { astroContainer, dashboardRequest, setCookies } from "@/test/astro-container"
import type { AstroCookies } from "astro"

const SECRET = "test-session-secret-at-least-32-characters-long"
const WALLET = "GTESTWALLET234567ABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABC"

/** The key the API signs refresh tokens with, apart from the one of the access tokens. */
const REFRESH_KEY = createHmac("sha256", SECRET).update("brujula-derived-key\nsession-refresh-token").digest()

function sign(claims: object, key: string | Buffer = SECRET): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url")
  const head = `${part({ alg: "HS256", typ: "JWT" })}.${part(claims)}`
  return `${head}.${createHmac("sha256", key).update(head).digest("base64url")}`
}

function mint(exp = Math.floor(Date.now() / 1000) + 3600, sub = WALLET): string {
  return sign({ sub, exp, jti: Math.random().toString(16).slice(2) })
}

function mintRefresh(sub = WALLET, exp = Math.floor(Date.now() / 1000) + 7 * 24 * 3600): string {
  return sign({ typ: "refresh", sub, exp, sid: "s".repeat(32), jti: Math.random().toString(16).slice(2) }, REFRESH_KEY)
}

beforeEach(() => {
  vi.stubEnv("SESSION_TOKEN_SECRET", SECRET)
  vi.stubEnv("API_INTERNAL_URL", "http://api.internal")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function call(module: object, request: Request) {
  const container = await astroContainer()
  return container.renderToResponse(module as never, { routeType: "endpoint", request })
}

function jar(values: Record<string, string>): AstroCookies {
  return { get: (name: string) => (name in values ? { value: values[name] } : undefined) } as unknown as AstroCookies
}

describe("/api/session", () => {
  test("POST keeps a valid token in an httpOnly cookie", async () => {
    const token = mint()
    const response = await call(
      Session,
      new Request("http://localhost:3002/api/session", {
        method: "POST",
        body: JSON.stringify({ token }),
        headers: { "content-type": "application/json" },
      }),
    )
    expect(await response.json()).toEqual({ status: 200, message: "Signed in", code: "ok", data: { address: WALLET } })
    expect(setCookies(response)[SESSION_COOKIE]).toMatch(/HttpOnly/i)
  })

  test("POST refuses a forged token and sets nothing", async () => {
    const forged = `${mint().split(".").slice(0, 2).join(".")}.bad`
    const response = await call(
      Session,
      new Request("http://localhost:3002/api/session", { method: "POST", body: JSON.stringify({ token: forged }) }),
    )
    expect(await response.json()).toMatchObject({ status: 401, code: "wallet_session_invalid", data: { reason: "bad_signature" } })
    expect(setCookies(response)[SESSION_COOKIE]).toBeUndefined()
  })

  test("GET reads the cookie, DELETE expires it", async () => {
    const read = await call(Session, dashboardRequest("/api/session", { cookies: { [SESSION_COOKIE]: mint() } }))
    expect((await read.json()).data).toEqual({ address: WALLET })

    const gone = await call(Session, dashboardRequest("/api/session", { method: "DELETE" }))
    expect(setCookies(gone)[SESSION_COOKIE]).toMatch(/Max-Age=0/i)
  })
})

describe("session renewal", () => {
  const sameOrigin = { "sec-fetch-site": "same-origin" }
  const now = () => Math.floor(Date.now() / 1000)

  function apiAnswers(answer: () => Response) {
    const fetcher = vi.fn(async () => answer())
    vi.stubGlobal("fetch", fetcher)
    return fetcher
  }

  test("POST keeps the refresh token in a cookie of its own", async () => {
    const response = await call(
      Session,
      new Request("http://localhost:3002/api/session", {
        method: "POST",
        body: JSON.stringify({ token: mint(), refresh_token: mintRefresh() }),
      }),
    )
    expect(response.status).toBe(200)
    expect(setCookies(response)[SESSION_COOKIE]).toMatch(/HttpOnly/i)
    expect(setCookies(response)[REFRESH_COOKIE]).toMatch(/HttpOnly/i)
  })

  test("POST refuses a refresh token as the session, or one of another wallet", async () => {
    const post = (body: object) =>
      call(Session, new Request("http://localhost:3002/api/session", { method: "POST", body: JSON.stringify(body) }))
    const asSession = await post({ token: mintRefresh() })
    expect(asSession.status).toBe(401)
    const other = await post({ token: mint(), refresh_token: mintRefresh("GOTHERWALLET") })
    expect(other.status).toBe(401)
    expect(setCookies(other)[SESSION_COOKIE]).toBeUndefined()
    expect(setCookies(other)[REFRESH_COOKIE]).toBeUndefined()
  })

  test("a fresh session is handed back as is, without asking the API", async () => {
    const fetcher = apiAnswers(() => refusal(500, "internal_error"))
    const token = mint()
    const response = await call(
      SessionRefresh,
      dashboardRequest("/api/session/refresh", { method: "POST", headers: sameOrigin, cookies: { [SESSION_COOKIE]: token, [REFRESH_COOKIE]: mintRefresh() } }),
    )
    expect((await response.json()).data).toMatchObject({ address: WALLET, token })
    expect(fetcher).not.toHaveBeenCalled()
  })

  test("an ended access token is renewed with the refresh token, and both cookies replaced", async () => {
    const next = mint()
    const nextRefresh = mintRefresh()
    const fetcher = apiAnswers(() => ok({ token: next, refresh_token: nextRefresh, expires_in: 3600 }))
    const refresh = mintRefresh()
    const response = await call(
      SessionRefresh,
      dashboardRequest("/api/session/refresh", { method: "POST", headers: sameOrigin, cookies: { [REFRESH_COOKIE]: refresh } }),
    )
    expect(response.status).toBe(200)
    expect((await response.json()).data).toMatchObject({ address: WALLET, token: next })
    expect(fetcher).toHaveBeenCalledWith("http://api.internal/api/v2/sessions/refresh", expect.objectContaining({ method: "POST", body: JSON.stringify({ refresh_token: refresh }) }))
    expect(setCookies(response)[SESSION_COOKIE]).toContain(next)
    expect(setCookies(response)[REFRESH_COOKIE]).toContain(nextRefresh)
  })

  test("renews a session about to end, and keeps it when another request just did (409)", async () => {
    const ending = mint(now() + 60)
    apiAnswers(() => refusal(409, "refresh_token_in_use"))
    const busy = await call(
      SessionRefresh,
      dashboardRequest("/api/session/refresh", { method: "POST", headers: sameOrigin, cookies: { [SESSION_COOKIE]: ending, [REFRESH_COOKIE]: mintRefresh() } }),
    )
    expect((await busy.json()).data).toMatchObject({ token: ending })
    expect(setCookies(busy)[SESSION_COOKIE]).toBeUndefined()

    const gone = await call(
      SessionRefresh,
      dashboardRequest("/api/session/refresh", { method: "POST", headers: sameOrigin, cookies: { [REFRESH_COOKIE]: mintRefresh() } }),
    )
    expect(gone.status).toBe(409)
  })

  test("a refresh the API refuses ends the session in this browser", async () => {
    apiAnswers(() => refusal(401, "refresh_token_invalid"))
    const response = await call(
      SessionRefresh,
      dashboardRequest("/api/session/refresh", { method: "POST", headers: sameOrigin, cookies: { [SESSION_COOKIE]: mint(now() + 60), [REFRESH_COOKIE]: mintRefresh() } }),
    )
    expect(response.status).toBe(401)
    expect(setCookies(response)[SESSION_COOKIE]).toMatch(/Max-Age=0/i)
    expect(setCookies(response)[REFRESH_COOKIE]).toMatch(/Max-Age=0/i)
  })

  test("the refresh route is same-origin only and needs a session", async () => {
    const fetcher = apiAnswers(() => refusal(500, "internal_error"))
    const cross = await call(
      SessionRefresh,
      dashboardRequest("/api/session/refresh", { method: "POST", headers: { "sec-fetch-site": "cross-site" }, cookies: { [SESSION_COOKIE]: mint() } }),
    )
    expect(cross.status).toBe(403)
    const none = await call(SessionRefresh, dashboardRequest("/api/session/refresh", { method: "POST", headers: sameOrigin }))
    expect(none.status).toBe(401)
    expect(fetcher).not.toHaveBeenCalled()
  })

  test("GET renews too, so a page that asks who is signed in finds the session", async () => {
    apiAnswers(() => ok({ token: mint(), refresh_token: mintRefresh(), expires_in: 3600 }))
    const read = await call(Session, dashboardRequest("/api/session", { cookies: { [REFRESH_COOKIE]: mintRefresh() } }))
    expect((await read.json()).data).toEqual({ address: WALLET })
  })

  test("DELETE revokes the session at the API and clears both cookies", async () => {
    const fetcher = apiAnswers(() => ok())
    const refresh = mintRefresh()
    const gone = await call(Session, dashboardRequest("/api/session", { method: "DELETE", cookies: { [SESSION_COOKIE]: mint(), [REFRESH_COOKIE]: refresh } }))
    expect(fetcher).toHaveBeenCalledWith("http://api.internal/api/v2/sessions/current", expect.objectContaining({ method: "DELETE", headers: expect.objectContaining({ Authorization: `Bearer ${refresh}` }) }))
    expect(setCookies(gone)[SESSION_COOKIE]).toMatch(/Max-Age=0/i)
    expect(setCookies(gone)[REFRESH_COOKIE]).toMatch(/Max-Age=0/i)
  })

  test("renewal runs on page loads only", () => {
    const page = (path: string, headers: Record<string, string>, method = "GET") =>
      isPageLoad(new Request(`http://localhost:3002${path}`, { method, headers }), path)
    expect(page("/pm", { "sec-fetch-dest": "document" })).toBe(true)
    expect(page("/escrows/abc", { accept: "text/html,*/*" })).toBe(true)
    expect(page("/pm", { "sec-fetch-dest": "empty" })).toBe(false)
    expect(page("/api/plans", { "sec-fetch-dest": "document" })).toBe(false)
    expect(page("/_astro/x.js", { "sec-fetch-dest": "document" })).toBe(false)
    expect(page("/favicon.svg", { accept: "text/html" })).toBe(false)
    expect(page("/pm", { "sec-fetch-dest": "document" }, "POST")).toBe(false)
  })
})

describe("/api/profile", () => {
  test("forwards to the API with the cookie's token", async () => {
    const token = mint()
    const fetcher = vi.fn(async () => ok({ registered: true, display_name: "Ana" }))
    vi.stubGlobal("fetch", fetcher)

    const response = await call(Profile, dashboardRequest("/api/profile", { cookies: { [SESSION_COOKIE]: token } }))
    expect((await response.json()).data).toEqual({ registered: true, display_name: "Ana" })
    expect(fetcher).toHaveBeenCalledWith(
      "http://api.internal/api/v2/profiles/me",
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: `Bearer ${token}` }) }),
    )
  })

  test("without a session it never calls the API", async () => {
    const fetcher = vi.fn()
    vi.stubGlobal("fetch", fetcher)
    const response = await call(Profile, dashboardRequest("/api/profile"))
    expect(response.status).toBe(401)
    expect(fetcher).not.toHaveBeenCalled()
  })
})

describe("/api/plans", () => {
  const SAME_ORIGIN = { "sec-fetch-site": "same-origin" }

  test("another site cannot spend a signed-in person's plans", async () => {
    const fetcher = vi.fn()
    vi.stubGlobal("fetch", fetcher)
    const response = await call(
      Plans,
      new Request("http://localhost:3002/api/plans", { method: "POST", body: "{}", headers: { "sec-fetch-site": "cross-site", cookie: `${CODE_REVIEW_COOKIE}=tok` } }),
    )
    expect(response.status).toBe(403)
    expect(fetcher).not.toHaveBeenCalled()
  })

  test("forwards the body with the Bearer token and relays the answer", async () => {
    const fetcher = vi.fn(async () => {
      const answer = refusal(429, "plan_limit_reached")
      answer.headers.set("retry-after", "30")
      return answer
    })
    vi.stubGlobal("fetch", fetcher)
    const tok = "github-session"

    const response = await call(
      Plans,
      new Request("http://localhost:3002/api/plans", {
        method: "POST",
        body: JSON.stringify({ brief: "x" }),
        headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie: `${CODE_REVIEW_COOKIE}=${tok}` },
      }),
    )
    expect(await response.json()).toMatchObject({ status: 429, code: "plan_limit_reached" })
    expect(response.headers.get("retry-after")).toBe("30")
    expect(fetcher).toHaveBeenCalledWith(
      "http://api.internal/api/v2/plans",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ brief: "x" }), headers: expect.objectContaining({ Authorization: `Bearer ${tok}` }) }),
    )
  })

  test("a revision has its own address, and a body that is not JSON goes nowhere", async () => {
    const fetcher = vi.fn(async () => ok({ plan: {}, skipped_files: [] }, 201))
    vi.stubGlobal("fetch", fetcher)
    const send = (body: string) =>
      call(Revisions, new Request("http://localhost:3002/api/plans/revisions", { method: "POST", body, headers: { ...SAME_ORIGIN, cookie: `${CODE_REVIEW_COOKIE}=tok` } }))
    expect((await send("{}")).status).toBe(201)
    expect(fetcher).toHaveBeenCalledWith("http://api.internal/api/v2/plans/revisions", expect.anything())
    fetcher.mockClear()
    expect(await (await send("{")).json()).toMatchObject({ status: 400, code: "invalid_json" })
    expect(fetcher).not.toHaveBeenCalled()
  })

  test("no cookie, no request", async () => {
    const fetcher = vi.fn()
    vi.stubGlobal("fetch", fetcher)
    const response = await call(Plans, new Request("http://localhost:3002/api/plans", { method: "POST", body: "{}", headers: SAME_ORIGIN }))
    expect(response.status).toBe(401)
    expect(fetcher).not.toHaveBeenCalled()
  })

  test("a wallet session is not a way in", async () => {
    const fetcher = vi.fn()
    vi.stubGlobal("fetch", fetcher)
    const response = await call(Plans, new Request("http://localhost:3002/api/plans", { method: "POST", body: "{}", headers: { ...SAME_ORIGIN, cookie: `${SESSION_COOKIE}=${mint()}` } }))
    expect(response.status).toBe(401)
    expect(fetcher).not.toHaveBeenCalled()
  })

  test("an unreachable API is a 502", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("connect ECONNREFUSED")
    }))
    const response = await call(
      Plans,
      new Request("http://localhost:3002/api/plans", { method: "POST", body: "{}", headers: { ...SAME_ORIGIN, cookie: `${CODE_REVIEW_COOKIE}=tok` } }),
    )
    expect(response.status).toBe(502)
  })
})

describe("the wall", () => {
  test("escrows ask for the wallet first; the screens that run agents ask for GitHub, on the page", () => {
    for (const path of ["/escrows", "/escrows/x"]) expect(isProtected(path)).toBe(true)
    for (const path of ["/pm", "/hire", "/knowledge", "/agents", "/code-review", "/login", "/escrowsx", "/"]) expect(isProtected(path)).toBe(false)
  })

  test("the login link keeps the path and query, never a URL", () => {
    expect(loginRedirect(new URL("http://localhost:3002/hire?x=1"))).toBe("/login?returnTo=%2Fhire%3Fx%3D1")
  })

  test("requireAppSession: expired, unregistered and fine", async () => {
    expect(await requireAppSession(jar({}))).toEqual({ ok: false, redirect: "/login" })
    expect(await requireAppSession(jar({ [SESSION_COOKIE]: mint(Math.floor(Date.now() / 1000) - 10) }))).toEqual({
      ok: false,
      redirect: "/login?reason=expired",
    })

    const fetcher = vi.fn()
    vi.stubGlobal("fetch", fetcher)
    expect(await requireAppSession(jar({ [SESSION_COOKIE]: mint() }))).toEqual({ ok: true, address: WALLET })
    expect(fetcher).not.toHaveBeenCalled()
  })
})
