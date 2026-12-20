import { clearSessionToken, getWalletAuthHeader, walletAuthFetch } from "@/lib/wallet-auth"
import { getPublicKey, getSavedWallet, signMessage } from "@/lib/wallet"

vi.mock("@/lib/wallet", () => ({
  getSavedWallet: vi.fn(),
  getPublicKey: vi.fn(),
  signMessage: vi.fn(),
}))
// Exact challenge parsing and network binding are covered by marketplace-network.test.ts.
vi.mock("@/lib/sep53", () => ({ signInMessage: () => "challenge" }))

const request = vi.fn(async (url: string, init?: RequestInit) => {
  if (url.includes("/sep53-challenge?")) return Response.json({})
  if (url.endsWith("/api/auth/session")) return Response.json({ token: "fixture", expires_in: 3600 })
  if (url === "/api/session" && init?.method === "DELETE") return new Response(null, { status: 204 })
  if (url === "/api/session") return Response.json({ address: "GCLIENT" })
  throw Error("Unexpected request")
})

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
})

it("shares one signature and reuses the session without a saved wallet", async () => {
  const headers = await Promise.all([getWalletAuthHeader(), getWalletAuthHeader()])
  expect(headers).toEqual(["Bearer fixture", "Bearer fixture"])
  await expect(getWalletAuthHeader()).resolves.toBe("Bearer fixture")
  expect(signMessage).toHaveBeenCalledExactlyOnceWith("challenge", "GCLIENT")
  expect(request).toHaveBeenCalledTimes(3)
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
  expect(request).toHaveBeenCalledTimes(1)
})

it("does not revive a session cleared during a pending signature", async () => {
  vi.mocked(signMessage).mockImplementationOnce(async () => {
    await clearSessionToken()
    return "signed"
  })
  await expect(getWalletAuthHeader()).rejects.toThrow("Wallet changed")
  expect(request).toHaveBeenCalledTimes(2)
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
  expect(request.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(1)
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
