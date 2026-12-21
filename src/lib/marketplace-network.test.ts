const signMessage = vi.hoisted(() => vi.fn(async () => "signature"))
vi.mock("@/lib/wallet", () => ({ getSavedWallet: () => "GCLIENT", signMessage }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
  vi.clearAllMocks()
  sessionStorage.clear()
})

it.each(["public", "testnet"])(
  "uses the %s network for SEP-53, cached login and Registry V2",
  async (network) => {
    vi.stubEnv("PUBLIC_STELLAR_NETWORK", network.toUpperCase())
    const { getWalletAuthHeader } = await import("@/lib/wallet-auth")
    const { readRegistry } = await import("@/lib/registry")
    const { origin, host } = window.location
    const now = Math.floor(Date.now() / 1000)
    const iso = (t: number) => new Date(t * 1000).toISOString().replace(".000Z", "Z")
    const nonce = "ab".repeat(32)
    const message = [
      host + " wants you to sign in with your Stellar account:",
      "GCLIENT",
      "",
      "Audience: " + origin,
      "Network: " + network,
      "Nonce: " + nonce,
      "Issued At: " + iso(now),
      "Expiration Time: " + iso(now + 300),
    ].join("\n")
    const challenge = { network, audience: origin, message, nonce, issued_at: now, expires_at: now + 300 }
    const registry_contract = "C" + "A".repeat(55)
    const other = network === "public" ? "testnet" : "public"
    const responses = [
      { ...challenge, network: other, message: message.replace("Network: " + network, "Network: " + other) },
      challenge,
      { token: "fixture", expires_in: 3600 },
      { address: "GCLIENT" },
      { network: other, registry_contract },
      { network, registry_contract },
      { registry_contract, count: 0, start: 0, agents: [] },
    ]
    vi.stubGlobal(
      "fetch",
      // No session in the cookies to resume, so every sign-in reaches the wallet.
      vi.fn(async (url: string) =>
        url === "/api/session/refresh" ? Response.json({ address: null }, { status: 401 }) : Response.json(responses.shift()),
      ),
    )
    await expect(getWalletAuthHeader()).rejects.toThrow("Invalid")
    expect(signMessage).not.toHaveBeenCalled()
    await expect(getWalletAuthHeader()).resolves.toBe("Bearer fixture")
    await expect(getWalletAuthHeader()).resolves.toBe("Bearer fixture")
    expect(signMessage).toHaveBeenCalledTimes(1)
    expect(signMessage).toHaveBeenCalledWith(message, "GCLIENT")
    const signal = new AbortController().signal
    await expect(readRegistry(signal)).rejects.toThrow("Invalid Registry")
    await expect(readRegistry(signal)).resolves.toEqual({ contract: registry_contract, agents: [] })
  },
)
