import { Keypair, Networks } from "@stellar/stellar-sdk"
import { paymentTotals } from "@/lib/escrow-demo"
import { liveLedger } from "@/lib/testnet-payments"
import { recent } from "@/lib/public-activity"
import { readEntries } from "@/lib/evidence-rpc"

const source = Keypair.random().publicKey()
vi.mock("@/lib/local-demo", () => ({ testnetPreview: true, localDemo: false, realAgents: false }))
vi.mock("@stellar/freighter-api", () => ({
  isConnected: async () => ({ isConnected: true }),
  getAddress: async () => ({ address: source }),
  getNetworkDetails: async () => ({ networkPassphrase: Networks.TESTNET }),
}))
vi.mock("@/lib/evidence-rpc", async (original) => ({
  ...(await original<typeof import("@/lib/evidence-rpc")>()),
  readEntries: vi.fn(),
}))
vi.mock("@/lib/public-activity", async (original) => ({
  ...(await original<typeof import("@/lib/public-activity")>()),
  recent: vi.fn(),
}))

const row = {
  client: source,
  amount: 100_0000000n,
  status: ["Resolved"],
  deadline: 10n,
  funded_at: 0n,
  review_window: 20n,
  submitted_at: 8n,
  payees: [
    { handle: "one", amount: 75_0000000n },
    { handle: "two", amount: 25_0000000n },
  ],
}
const event = {
  subject: "job",
  name: "escrow_resolved",
  hash: "a".repeat(64),
  body: { client_amount: 80_0000000n, agent_amount: 20_0000000n },
}
beforeEach(() => {
  vi.stubGlobal("location", { origin: "http://127.0.0.1:3011" })
  vi.stubGlobal("fetch", async () => Response.json({ balances: [] }))
  const key = "brujula:freighter:testnet"
  sessionStorage.setItem(key, source)
  localStorage.setItem(key + ":" + source, JSON.stringify({ job: { task: "demo", deliveries: [] } }))
  vi.mocked(readEntries).mockResolvedValue(new Map([["job", row]]))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  localStorage.clear()
  sessionStorage.clear()
})

it("uses only the matching resolution event and distributes the actual agent share", async () => {
  vi.mocked(recent).mockResolvedValueOnce([{ ...event, subject: "other", body: {} }, event])
  const { escrows } = await liveLedger()
  expect(escrows[0]).toMatchObject({ refund: "80", payouts: ["15", "5"] })
  expect(paymentTotals(escrows)).toEqual({ locked: 0n, paid: 20_0000000n })
})

it.each(["missing", "inconsistent", "offline"])(
  "does not guess a split when history is %s",
  async (reason) => {
    if (reason === "offline") vi.mocked(recent).mockRejectedValueOnce(Error("offline"))
    else
      vi.mocked(recent).mockResolvedValueOnce(
        reason === "missing" ? [] : [{ ...event, body: { ...event.body, agent_amount: 30_0000000n } }],
      )
    const { escrows } = await liveLedger()
    expect(escrows[0].refund).toBeUndefined()
    expect(escrows[0].payouts).toBeUndefined()
    expect(paymentTotals(escrows)).toEqual({ locked: 0n, paid: undefined })
  },
)

it("keeps released funds exact without reading resolution history", async () => {
  vi.mocked(readEntries).mockResolvedValueOnce(new Map([["job", { ...row, status: ["Released"] }]]))
  const { escrows } = await liveLedger()
  expect(escrows[0]).toMatchObject({ refund: "0", payouts: ["75", "25"] })
  expect(recent).not.toHaveBeenCalled()
})
