import { clearSessionToken, getWalletAuthHeader, walletAuthFetch } from "@/lib/wallet-auth"
import { getPublicKey, getSavedWallet, signMessage } from "@/lib/wallet"

vi.mock("@/lib/wallet", () => ({
  getSavedWallet: vi.fn(),
  getPublicKey: vi.fn(),
  signMessage: vi.fn(),
}))
// Exact challenge parsing and network binding are covered by marketplace-network.test.ts.
vi.mock("@/lib/sep53", () => ({ signInMessage: () => "challenge" }))

/** What `/api/session/refresh` answers: by default there is no session to resume. */
let cookieSession: { address: string; token: string; expires_in: number } | null = null

const request = vi.fn(async (url: string, init?: RequestInit) => {
  if (url.includes("/sep53-challenge?")) return Response.json({})
  if (url.endsWith("/api/auth/session"))
    return Response.json({ token: "fixture", expires_in: 3600, refresh_token: "refresh-fixture" })
  if (url === "/api/session/refresh")
    return cookieSession ? Response.json(cookieSession) : Response.json({ address: null }, { status: 401 })
  if (url === "/api/session" && init?.method === "DELETE") return new Response(null, { status: 204 })
  if (url === "/api/session") return Response.json({ address: "GCLIENT" })
  throw Error("Unexpected request")
})

const calls = (path: string) => request.mock.calls.filter(([url]) => url === path || String(url).endsWith(path))

beforeEach(() => {
  vi.stubGlobal("fetch", request)
  vi.mocked(getSavedWallet).mockReturnValue(null)
  vi.mocked(getPublicKey).mockResolvedValue("GCLIENT")
  vi.mocked(signMessage).mockResolvedValue("signed")
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  sessionStorage.clear()
  cookieSession = null
})

it("shares one signature and reuses the session without a saved wallet", async () => {
  const headers = await Promise.all([getWalletAuthHeader(), getWalletAuthHeader()])
  expect(headers).toEqual(["Bearer fixture", "Bearer fixture"])
  await expect(getWalletAuthHeader()).resolves.toBe("Bearer fixture")
  expect(signMessage).toHaveBeenCalledExactlyOnceWith("challenge", "GCLIENT")
  // One resume (no session yet), the challenge, the exchange and the cookie.
  expect(request).toHaveBeenCalledTimes(4)
  expect(JSON.parse(String(calls("/api/session").at(-1)?.[1]?.body))).toEqual({
    token: "fixture",
    refresh_token: "refresh-fixture",
  })
})

it("does not reuse a cached session for another extension account", async () => {
  await getWalletAuthHeader()
  vi.mocked(getPublicKey).mockResolvedValue("GOTHER")
  vi.mocked(signMessage).mockRejectedValueOnce(Error("cancelled"))
  await expect(getWalletAuthHeader()).rejects.toThrow("cancelled")
  expect(signMessage).toHaveBeenLastCalledWith("challenge", "GOTHER")
})

it("stops before exchanging a signature if the extension account changes", async () => {
  vi.mocked(signMessage).mockImplementationOnce(async () => {
    vi.mocked(getPublicKey).mockResolvedValue("GOTHER")
    return "signed"
  })
  await expect(getWalletAuthHeader()).rejects.toThrow("Wallet changed")
  expect(signMessage).toHaveBeenCalledOnce()
  expect(request).toHaveBeenCalledTimes(2)
})

it("does not revive a session cleared during a pending signature", async () => {
  vi.mocked(signMessage).mockImplementationOnce(async () => {
    await clearSessionToken()
    return "signed"
  })
  await expect(getWalletAuthHeader()).rejects.toThrow("Wallet changed")
  expect(request).toHaveBeenCalledTimes(3)
  expect(sessionStorage.length).toBe(0)
})

it("does not prompt or send a challenge if the extension has no active account", async () => {
  vi.mocked(getPublicKey).mockResolvedValue("")
  await expect(getWalletAuthHeader()).rejects.toThrow()
  expect(signMessage).not.toHaveBeenCalled()
  expect(request).not.toHaveBeenCalled()
})

function gate() {
  let open!: () => void
  const wait = new Promise<void>((resolve) => {
    open = resolve
  })
  return { wait, open }
}

async function rejectedSession(replacement = "fresh") {
  await getWalletAuthHeader()
  vi.clearAllMocks()
  const late = gate()
  const sent = gate()
  const headers: string[] = []
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/api/auth/session")) return Response.json({ token: replacement, expires_in: 3600 })
    if (!url.startsWith("/protected")) return request(url, init)
    const auth = new Headers(init.headers).get("Authorization")!
    headers.push(auth)
    if (headers.length <= 2 && auth === "Bearer fixture") {
      if (url === "/protected/late") {
        sent.open()
        await late.wait
      }
      return new Response(null, { status: 401 })
    }
    return new Response(null, { status: url === "/protected/denied" ? 401 : 200 })
  })
  const delayed = walletAuthFetch("/protected/late")
  await sent.wait
  return { delayed, late, headers }
}

it("joins an in-flight signature when another request receives a 401", async () => {
  const { delayed, late, headers } = await rejectedSession()
  const signing = gate()
  const finish = gate()
  vi.mocked(signMessage).mockImplementationOnce(async () => {
    signing.open()
    await finish.wait
    return "signed"
  })
  const first = walletAuthFetch("/protected/first")
  await signing.wait
  late.open()
  // Let the second 401 run while the wallet prompt is still open.
  await new Promise((resolve) => setTimeout(resolve, 0))
  finish.open()
  const responses = await Promise.all([first, delayed])
  expect(responses.map((r) => r.status)).toEqual([200, 200])
  expect(headers).toEqual(["Bearer fixture", "Bearer fixture", "Bearer fresh", "Bearer fresh"])
  expect(signMessage).toHaveBeenCalledOnce()
  // Renewing never deletes the cookie: a cancelled signature must not sign anyone out.
  expect(request.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(0)
})

it.each(["fresh", "fixture"])(
  "keeps the replacement token (%s) on a late 401 and retries once",
  async (token) => {
    const { delayed, late, headers } = await rejectedSession(token)
    expect((await walletAuthFetch("/protected/denied")).status).toBe(401)
    late.open()
    expect((await delayed).status).toBe(200)
    expect(headers).toHaveLength(4)
    expect(signMessage).toHaveBeenCalledOnce()
  },
)

it("does not sign back in on a late 401 after logout", async () => {
  const { delayed, late } = await rejectedSession()
  await clearSessionToken()
  late.open()
  expect((await delayed).status).toBe(401)
  expect(signMessage).not.toHaveBeenCalled()
})

it("never replays a rejected request under a different wallet", async () => {
  const { delayed, late, headers } = await rejectedSession()
  vi.mocked(getPublicKey).mockResolvedValue("GOTHER")
  late.open()
  await expect(delayed).rejects.toThrow("Wallet changed")
  expect(headers).toHaveLength(1)
  expect(signMessage).not.toHaveBeenCalled()
})

it("resumes the cookie session in a new tab without asking the wallet", async () => {
  cookieSession = { address: "GCLIENT", token: "from-cookie", expires_in: 3000 }
  await expect(getWalletAuthHeader()).resolves.toBe("Bearer from-cookie")
  await expect(getWalletAuthHeader()).resolves.toBe("Bearer from-cookie")
  expect(signMessage).not.toHaveBeenCalled()
  expect(calls("/api/session/refresh")).toHaveLength(1)
})

it("never resumes another wallet's session", async () => {
  cookieSession = { address: "GOTHER", token: "theirs", expires_in: 3000 }
  await expect(getWalletAuthHeader()).resolves.toBe("Bearer fixture")
  expect(signMessage).toHaveBeenCalledOnce()
})

it("a sign-in asked for on purpose always signs", async () => {
  cookieSession = { address: "GCLIENT", token: "from-cookie", expires_in: 3000 }
  await expect(getWalletAuthHeader(true)).resolves.toBe("Bearer fixture")
  expect(signMessage).toHaveBeenCalledOnce()
  expect(calls("/api/session/refresh")).toHaveLength(0)
})

it("on a 401 takes the renewed session from the cookie, without a signature", async () => {
  await getWalletAuthHeader()
  vi.clearAllMocks()
  cookieSession = { address: "GCLIENT", token: "renewed", expires_in: 3600 }
  const headers: string[] = []
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url !== "/protected") return request(url, init)
    const auth = new Headers(init.headers).get("Authorization")!
    headers.push(auth)
    return new Response(null, { status: auth === "Bearer fixture" ? 401 : 200 })
  })
  expect((await walletAuthFetch("/protected")).status).toBe(200)
  expect(headers).toEqual(["Bearer fixture", "Bearer renewed"])
  expect(signMessage).not.toHaveBeenCalled()
  expect(request.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(0)
})

it("signs again when the cookie only has the token the API just refused", async () => {
  await getWalletAuthHeader()
  vi.clearAllMocks()
  cookieSession = { address: "GCLIENT", token: "fixture", expires_in: 3600 }
  vi.mocked(signMessage).mockResolvedValue("signed")
  let refused = false
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/api/auth/session")) return Response.json({ token: "signed-again", expires_in: 3600 })
    if (url !== "/protected") return request(url, init)
    const auth = new Headers(init.headers).get("Authorization")
    if (auth === "Bearer fixture" && !refused) {
      refused = true
      return new Response(null, { status: 401 })
    }
    return new Response(null, { status: auth === "Bearer signed-again" ? 200 : 401 })
  })
  expect((await walletAuthFetch("/protected")).status).toBe(200)
  expect(signMessage).toHaveBeenCalledOnce()
})

