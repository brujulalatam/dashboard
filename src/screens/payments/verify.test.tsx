/** /verify on a payment held by Trustless Work: the document against the payment's own contract. */

import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { canonical, sha256, type Evidence } from "@/lib/evidence"
import { es } from "@/lib/i18n/es"
import { CONTRACT, payment } from "@/test/payment-fixtures"

const nav = vi.hoisted(() => ({ search: "" }))
const chain = vi.hoisted(() => ({ readContract: vi.fn() }))
const api = vi.hoisted(() => ({ readPaymentEvidence: vi.fn() }))
vi.mock("@/lib/navigation", () => ({ useSearchParams: () => new URLSearchParams(nav.search) }))
vi.mock("@/lib/payments/contract", () => chain)
vi.mock("@/lib/payments/api", () => api)

import VerifyPage from "@/screens/verify"

const OTHER_CONTRACT = `C${"A".repeat(55)}`
const p = payment()
const document_: Evidence = {
  format: "brujula-evidence/1",
  network: "testnet",
  escrow_contract: CONTRACT,
  task_id: p.id,
  agent: { handle: p.agent, delivery_key: p.roles.service_provider },
  deliverable: { sha256: "00".repeat(32), size: 10, files: [{ path: "output.md", size: 3, sha256: "11".repeat(32) }] },
  tests: [{ name: "delivered_something", passed: true, detail: "ok" }],
  verdict: "passed",
  created_at: "2026-12-27T12:00:00Z",
}
const hash = await sha256(new TextEncoder().encode(canonical(document_)))
const onChain = (over = {}) => ({ payment: p.id, evidence: hash, provider: p.roles.service_provider, ...over })

beforeEach(() => {
  vi.resetAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
  nav.search = `?payment=${p.id}`
  api.readPaymentEvidence.mockResolvedValue({ document: document_, on_chain_hash: hash, contract_id: CONTRACT })
  chain.readContract.mockResolvedValue(onChain())
})

it("checks a payment opened from its link, against the contract and not the API", async () => {
  render(<VerifyPage />)
  expect(await screen.findByText(es["proof.partial"])).toHaveAttribute("data-match", "true")
  expect(chain.readContract).toHaveBeenCalledWith(CONTRACT)
  expect(screen.getByRole("link", { name: new RegExp(CONTRACT) })).toBeInTheDocument()
})

it("does not take the contract from a document somebody brings", async () => {
  nav.search = ""
  const forged = { ...document_, escrow_contract: OTHER_CONTRACT, verdict: "failed" }
  // Their own contract says exactly what the document needs.
  chain.readContract.mockResolvedValue(onChain({ evidence: await sha256(new TextEncoder().encode(canonical(forged))) }))
  render(<VerifyPage />)
  await userEvent.upload(screen.getByLabelText(es["proof.json"]), new File([JSON.stringify(forged)], "evidence.json"))
  await userEvent.click(await screen.findByRole("button", { name: es["proof.run"] }))
  expect(await screen.findByText(es["proof.wrong"])).toBeInTheDocument()
  expect(chain.readContract).not.toHaveBeenCalled()
})

it("checks a document somebody brings when it is the payment's", async () => {
  nav.search = ""
  render(<VerifyPage />)
  await userEvent.upload(screen.getByLabelText(es["proof.json"]), new File([JSON.stringify(document_)], "evidence.json"))
  await userEvent.click(await screen.findByRole("button", { name: es["proof.run"] }))
  expect(await screen.findByText(es["proof.partial"])).toHaveAttribute("data-match", "true")
})

it("does not match when the contract holds another hash", async () => {
  chain.readContract.mockResolvedValue(onChain({ evidence: "ee".repeat(32) }))
  render(<VerifyPage />)
  expect(await screen.findByText(es["proof.different"])).toHaveAttribute("data-match", "false")
})

it.each([
  ["another payment", { payment: "pay-other" }],
  ["another agent key", { provider: "GOTHER" }],
])("refuses a contract of %s", async (_, over) => {
  chain.readContract.mockResolvedValue(onChain(over))
  render(<VerifyPage />)
  expect(await screen.findByText(es["proof.wrong"])).toBeInTheDocument()
})

it("says when there is no contract, no delivery or no answer", async () => {
  chain.readContract.mockResolvedValueOnce(null)
  render(<VerifyPage />)
  expect(await screen.findByText(es["proof.unknown"])).toBeInTheDocument()
  const submit = () => userEvent.click(screen.getByRole("button", { name: es["proof.run"] }))
  chain.readContract.mockResolvedValueOnce(onChain({ evidence: null }))
  await submit()
  expect(await screen.findByText(es["proof.pending"])).toBeInTheDocument()
  chain.readContract.mockRejectedValueOnce(new Error("RPC down"))
  await submit()
  expect(await screen.findByText(es["proof.unavailable"])).toBeInTheDocument()
})
