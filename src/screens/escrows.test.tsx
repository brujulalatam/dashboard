/** The first contract's escrows: our record next to what the contract says. */

import { render, screen } from "@testing-library/react"
import { es } from "@/lib/i18n/es"
import type { PublicHire } from "@/lib/marketplace"
import { ok, page, refusal } from "@/test/answers"
import EscrowsPage from "@/screens/escrows"

const CONTRACT = `C${"A".repeat(55)}`
const hire = (over: Partial<PublicHire>): PublicHire => ({
  task_id: "t1",
  agent: "writer",
  status: "complete",
  settlement_status: "settled",
  deadline_unix: 1,
  created_at: 1,
  escrow_tx: "a".repeat(64),
  escrow_tx_url: "https://stellar.expert/explorer/testnet/tx/a",
  refund_tx: null,
  ...over,
})
const onChain = (escrow_status: string) => ({
  on_chain: true, escrow_status, amount_usdc: "0.15", contract_id: CONTRACT, contract_url: `https://stellar.expert/explorer/testnet/contract/${CONTRACT}`,
})

function useApi(answers: Record<string, Response>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => answers[url.replace(/^.*\/api\/v2/, "")] ?? refusal(502, "escrow_unreadable")))
}
afterEach(() => vi.unstubAllGlobals())

it("believes the contract, and shows when our record says something else", async () => {
  useApi({
    "/hires?limit=25": ok(page([hire({}), hire({ task_id: "t2", agent: "planner" })])),
    "/hires/t1/escrow": ok(onChain("Settled")),
    "/hires/t2/escrow": ok(onChain("Created")),
  })
  render(<EscrowsPage />)
  expect(await screen.findByText(es["escrows.mismatch"])).toBeInTheDocument()
  expect(screen.getByText(es["escrows.detail.settled"])).toBeInTheDocument()
  expect(screen.getByText(es["escrows.detail.locked"])).toBeInTheDocument()
  expect(screen.getByRole("link", { name: new RegExp(CONTRACT) })).toHaveAttribute("href", expect.stringContaining(CONTRACT))
})

it("does not say confirmed when the contract could not be read", async () => {
  useApi({ "/hires?limit=25": ok(page([hire({ refund_tx: "b".repeat(64), settlement_status: "refunded" })])) })
  render(<EscrowsPage />)
  expect(await screen.findByText(es["escrows.checking"])).toBeInTheDocument()
  expect(screen.getByRole("link", { name: new RegExp(es["escrows.refundTx"]) })).toHaveAttribute("href", `https://stellar.expert/explorer/testnet/tx/${"b".repeat(64)}`)
})

it("words a failure in the reader's language", async () => {
  useApi({ "/hires?limit=25": refusal(502, "network_unavailable") })
  render(<EscrowsPage />)
  expect(await screen.findByText(es["api.error.network_unavailable"], { exact: false })).toBeInTheDocument()
})
