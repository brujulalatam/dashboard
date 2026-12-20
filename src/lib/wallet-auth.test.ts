import { clearSessionToken, getWalletAuthHeader } from "@/lib/wallet-auth"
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
