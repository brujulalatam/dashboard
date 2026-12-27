/** Hiring on the first contract: what each call asks the API and what it does with the answer. */

// The Bearer a wallet signature buys has its own tests: here it is a header, so a call without it shows.
vi.mock("@/lib/wallet-auth", () => ({
  walletAuthFetch: (url: string, init: RequestInit) => fetch(url, { ...init, headers: { ...init.headers, Authorization: "Bearer wallet" } }),
}))

import { ApiError } from "@/lib/api-answer"
import type { ApiEvent } from "@/lib/api-events"
import {
  listHires,
  prepareDeposit,
  prepareWallet,
  quoteHire,
  readHireEscrow,
  runHire,
  searchAgents,
  settleHire,
  submitDeposit,
} from "@/lib/marketplace"
import { events, ok, page, refusal } from "@/test/answers"

const network = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
beforeEach(() => {
  network.mockReset()
  vi.stubGlobal("fetch", network)
})
afterEach(() => vi.unstubAllGlobals())

/** The last request: its method and path, its body, and whether the wallet signed in for it. */
function asked() {
  const [url, init] = network.mock.lastCall!
  const { pathname, search } = new URL(url)
  return {
    call: `${init.method} ${pathname}${search}`,
    body: init.body ? JSON.parse(String(init.body)) : undefined,
    signedIn: new Headers(init.headers).has("Authorization"),
  }
}

it("searches by capability and price, without a session", async () => {
  network.mockResolvedValue(ok({ matches: [{ handle: "writer" }], knowledge_nodes: 3 }))
  expect(await searchAgents(["writing"], 1)).toEqual([{ handle: "writer" }])
  expect(asked()).toEqual({ call: "POST /api/v2/listings/search", body: { capabilities: ["writing"], budget_xlm: 1 }, signedIn: false })
})

describe("the price", () => {
  const quote = { price: "0.15", estimated_cost: "0.10", budget_ceiling: "0.15", network: "stellar:testnet", payTo: "GPAY" }

  it("comes with the refusal to work for free", async () => {
    network.mockResolvedValue(refusal(402, "payment_required", { quote }))
    expect(await quoteHire("writer", "Write")).toEqual(quote)
    expect(asked()).toEqual({ call: "POST /api/v2/hires", body: { agent: "writer", task: "Write" }, signedIn: false })
  })

  it("is missing when the API refuses for something else, or asks for nothing", async () => {
    network.mockResolvedValueOnce(refusal(404, "agent_not_found"))
    await expect(quoteHire("gone", "Write")).rejects.toMatchObject({ code: "agent_not_found" })
    network.mockResolvedValueOnce(ok({ task_id: "t" }, 201))
    await expect(quoteHire("writer", "Write")).rejects.toBeInstanceOf(ApiError)
  })
})

it("prepares the deposit without a session and submits it with one", async () => {
  network.mockResolvedValueOnce(ok({ unsigned_xdr: "XDR", task_id: "x402-1" }))
  expect(await prepareDeposit("writer", "0.15", "GWALLET")).toMatchObject({ task_id: "x402-1" })
  expect(asked()).toEqual({
    call: "POST /api/v2/hires/transactions",
    body: { agent: "writer", amount_usdc: "0.15", wallet: "GWALLET" },
    signedIn: false,
  })

  network.mockResolvedValueOnce(ok({ task_id: "x402-1" }, 201))
  expect(await submitDeposit("SIGNED", "writer", "Write")).toMatchObject({ task_id: "x402-1" })
  expect(asked()).toEqual({
    call: "POST /api/v2/hires/submissions",
    body: { signed_xdr: "SIGNED", agent: "writer", task: "Write" },
    signedIn: true,
  })
})

describe("the work", () => {
  const seen: ApiEvent[] = []
  beforeEach(() => void (seen.length = 0))
  const run = () => runHire("x402-1", (event) => seen.push(event))

  it("is told as it happens", async () => {
    network.mockResolvedValue(events({ type: "log" }, { type: "complete" }))
    await run()
    expect(seen.map((event) => event.type)).toEqual(["log", "complete"])
    expect(asked()).toMatchObject({ call: "POST /api/v2/hires/x402-1/execute", signedIn: true })
  })

  describe("when the connection is cut, goes on in the server", () => {
    const hire = (status: string, deadline_unix = 4e9) => ok({ task_id: "x402-1", status, deadline_unix })
    beforeEach(() => {
      vi.useFakeTimers()
      network.mockResolvedValueOnce(events({ type: "log" }))
    })
    afterEach(() => vi.useRealTimers())

    it("so it waits until it ends", async () => {
      network.mockResolvedValueOnce(hire("running")).mockResolvedValueOnce(hire("complete"))
      const working = run()
      await vi.runAllTimersAsync()
      await working
      expect(network).toHaveBeenCalledTimes(3)
      expect(asked()).toMatchObject({ call: "GET /api/v2/hires/x402-1", signedIn: true })
    })

    it("also when reading it fails, and the server takes a while to answer again", async () => {
      const broken = new ReadableStream({ pull: (controller) => controller.error(new TypeError("network error")) })
      network.mockReset()
      network
        .mockResolvedValueOnce(new Response(broken))
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValueOnce(new Response("<html>", { status: 502 }))
        .mockResolvedValueOnce(hire("complete"))
      const working = run()
      await vi.runAllTimersAsync()
      await working
      expect(network).toHaveBeenCalledTimes(4)
    })

    it("but not forever, nor when the API refuses", async () => {
      network.mockRejectedValue(new TypeError("Failed to fetch"))
      const working = expect(run()).rejects.toThrow("Failed to fetch")
      await vi.runAllTimersAsync()
      await working
      expect(network).toHaveBeenCalledTimes(22)

      network.mockReset()
      network.mockResolvedValueOnce(events()).mockResolvedValueOnce(refusal(401, "session_expired"))
      await expect(run()).rejects.toMatchObject({ code: "session_expired" })
    })

    it.each([
      ["the agent failed", hire("failed"), "agent_failed"],
      ["its time is over", hire("running", 1), "agent_timeout"],
    ])("and says when %s", async (_, answer, code) => {
      network.mockResolvedValueOnce(answer)
      await expect(run()).rejects.toMatchObject({ code })
    })
  })

  it("fails when the agent does, and when it cannot start", async () => {
    network.mockResolvedValueOnce(events({ type: "log" }, { type: "error", code: "agent_failed", message: "The agent failed" }))
    await expect(run()).rejects.toMatchObject({ code: "agent_failed" })
    expect(seen.at(-1)?.type).toBe("error")
    network.mockResolvedValueOnce(refusal(409, "already_started"))
    await expect(run()).rejects.toMatchObject({ status: 409, code: "already_started" })
  })
})

it("settles with a call of its own: reading a job never moves money", async () => {
  network.mockResolvedValue(ok({ task_id: "x402-1", settlement_status: "settled" }))
  expect(await settleHire("x402-1")).toMatchObject({ settlement_status: "settled" })
  expect(asked()).toMatchObject({ call: "POST /api/v2/hires/x402-1/settlement", signedIn: true })
})

it("reads the public list and an escrow without a session, and the wallet with one", async () => {
  network.mockResolvedValueOnce(ok(page([{ task_id: "a/b" }])))
  expect((await listHires(25)).items).toHaveLength(1)
  expect(asked()).toMatchObject({ call: "GET /api/v2/hires?limit=25", signedIn: false })
  network.mockResolvedValueOnce(ok({ on_chain: true }))
  expect(await readHireEscrow("a/b")).toEqual({ on_chain: true })
  expect(asked()).toMatchObject({ call: "GET /api/v2/hires/a%2Fb/escrow", signedIn: false })
  network.mockResolvedValueOnce(ok({ has_trustline: true, usdc_balance: "5.0000000", trustline_xdr: null }))
  expect(await prepareWallet("GWALLET")).toMatchObject({ usdc_balance: "5.0000000" })
  expect(asked()).toMatchObject({ call: "POST /api/v2/wallets/GWALLET/preparation", signedIn: true })
})
