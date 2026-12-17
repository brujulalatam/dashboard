// @vitest-environment node

/**
 * The marketplace side of the server: the session cookie, the profile proxy
 * and the PM forward to the API (Contract A), plus the wall in front of the
 * screens that spend money.
 */

import { createHmac } from "node:crypto"
import * as Session from "@/pages/api/session"
import * as Profile from "@/pages/api/profile"
import * as Pm from "@/pages/api/pm"
import { hasProfile, requireAppSession } from "@/lib/app-session"
import { SESSION_COOKIE } from "@/lib/session"
import { isProtected, loginRedirect } from "@/middleware"
import { astroContainer, dashboardRequest, setCookies } from "@/test/astro-container"
import type { AstroCookies } from "astro"

const SECRET = "test-session-secret-at-least-32-characters-long"
const WALLET = "GTESTWALLET234567ABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABC"

function mint(exp = Math.floor(Date.now() / 1000) + 3600): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url")
  const head = `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: WALLET, exp })}`
  return `${head}.${createHmac("sha256", SECRET).update(head).digest("base64url")}`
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
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ address: WALLET })
    expect(setCookies(response)[SESSION_COOKIE]).toMatch(/HttpOnly/i)
  })

  test("POST refuses a forged token and sets nothing", async () => {
    const forged = `${mint().split(".").slice(0, 2).join(".")}.bad`
    const response = await call(
      Session,
      new Request("http://localhost:3002/api/session", { method: "POST", body: JSON.stringify({ token: forged }) }),
    )
    expect(response.status).toBe(401)
    expect(setCookies(response)[SESSION_COOKIE]).toBeUndefined()
  })

  test("GET reads the cookie, DELETE expires it", async () => {
    const read = await call(Session, dashboardRequest("/api/session", { cookies: { [SESSION_COOKIE]: mint() } }))
    expect(await read.json()).toEqual({ address: WALLET })

    const gone = await call(Session, dashboardRequest("/api/session", { method: "DELETE" }))
    expect(setCookies(gone)[SESSION_COOKIE]).toMatch(/Max-Age=0/i)
  })
})

describe("/api/profile", () => {
  test("forwards to the API with the cookie's token", async () => {
    const token = mint()
    const fetcher = vi.fn(async () => Response.json({ registered: true, display_name: "Ana" }))
    vi.stubGlobal("fetch", fetcher)

    const response = await call(Profile, dashboardRequest("/api/profile", { cookies: { [SESSION_COOKIE]: token } }))
    expect(await response.json()).toEqual({ registered: true, display_name: "Ana" })
    expect(fetcher).toHaveBeenCalledWith(
      "http://api.internal/api/profile",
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

describe("/api/pm", () => {
  test("forwards the body with the Bearer token and relays the answer", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ error: "slow down" }), { status: 429, headers: { "retry-after": "30", "content-type": "application/json" } }))
    vi.stubGlobal("fetch", fetcher)

    const response = await call(
      Pm,
      new Request("http://localhost:3002/api/pm", {
        method: "POST",
        body: JSON.stringify({ goal: "x" }),
        headers: { "content-type": "application/json", cookie: `${SESSION_COOKIE}=tok` },
      }),
    )
    expect(response.status).toBe(429)
    expect(response.headers.get("retry-after")).toBe("30")
    expect(fetcher).toHaveBeenCalledWith(
      "http://api.internal/api/pm",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ goal: "x" }), headers: expect.objectContaining({ Authorization: "Bearer tok" }) }),
    )
  })

  test("no cookie, no request", async () => {
    const fetcher = vi.fn()
    vi.stubGlobal("fetch", fetcher)
    const response = await call(Pm, new Request("http://localhost:3002/api/pm", { method: "POST", body: "{}" }))
    expect(response.status).toBe(401)
    expect(fetcher).not.toHaveBeenCalled()
  })

  test("an unreachable API is a 502", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("connect ECONNREFUSED")
    }))
    const response = await call(
      Pm,
      new Request("http://localhost:3002/api/pm", { method: "POST", body: "{}", headers: { cookie: `${SESSION_COOKIE}=tok` } }),
    )
    expect(response.status).toBe(502)
  })
})

describe("the wall", () => {
  test("money screens are protected, the catalogue and code review are not", () => {
    for (const path of ["/pm", "/hire", "/escrows/x", "/knowledge"]) expect(isProtected(path)).toBe(true)
    for (const path of ["/agentes", "/code-review", "/login", "/pmx", "/"]) expect(isProtected(path)).toBe(false)
  })

  test("the login link keeps the path and query, never a URL", () => {
    expect(loginRedirect(new URL("http://localhost:3002/hire?x=1"))).toBe("/login?volver=%2Fhire%3Fx%3D1")
  })

  test("requireAppSession: expired, unregistered and fine", async () => {
    expect(await requireAppSession(jar({}))).toEqual({ ok: false, redirect: "/login" })
    expect(await requireAppSession(jar({ [SESSION_COOKIE]: mint(Math.floor(Date.now() / 1000) - 10) }))).toEqual({
      ok: false,
      redirect: "/login?motivo=vencida",
    })

    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ registered: false })))
    expect(await requireAppSession(jar({ [SESSION_COOKIE]: mint() }))).toEqual({ ok: false, redirect: "/register" })

    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ registered: true })))
    expect(await requireAppSession(jar({ [SESSION_COOKIE]: mint() }))).toEqual({ ok: true, address: WALLET })
  })

  test("hasProfile fails open when the API is down", async () => {
    expect(await hasProfile("tok", (async () => {
      throw new TypeError("down")
    }) as typeof fetch)).toBe(true)
    expect(await hasProfile("tok", (async () => new Response("", { status: 503 })) as typeof fetch)).toBe(true)
  })
})
