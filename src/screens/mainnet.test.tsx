import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import { nativeToScVal } from "stellar-sdk-17"
import { I18nProvider } from "@/lib/i18n"
import { MAINNET, txUrl } from "@/lib/mainnet/config"
import { invokeContract, readContract } from "@/lib/mainnet/soroban"
import MainnetPage from "@/screens/mainnet"

const owner = "GAHJ6CQ7CE5NPXCYV427EW4QUBTFCTNU32FISFP2ZE4HPTQLJVVWY6NE"
const sign = vi.fn()
const record = {
  handle: "demo",
  owner,
  active: true,
  max_price: 10000000n,
  max_tokens: 4096,
  payout: owner,
  delivery_key: owner,
  arbiters: [],
  capabilities: ["research"],
}
vi.mock("@/lib/mainnet/soroban", () => ({ invokeContract: vi.fn(), readContract: vi.fn() }))
vi.mock("@/lib/mainnet/wallet", () => ({
  availableWallets: async () => [{ id: "cosmos", name: "Cosmos Pay" }],
  connectWallet: async () => ({ address: owner, name: "Cosmos Pay", sign }),
}))

const button = (name: string) => screen.getByRole("button", { name })
beforeEach(async () => {
  vi.resetAllMocks()
  vi.mocked(readContract).mockImplementation(async (_, method) =>
    method === "balance" ? 0n : method === "proposed_owner" ? null : record,
  )
  render(
    <I18nProvider initial="en">
      <MainnetPage />
    </I18nProvider>,
  )
  fireEvent.change(screen.getByPlaceholderText("Handle"), { target: { value: "demo" } })
  fireEvent.click(button("Look up"))
  expect(await screen.findByRole("button", { name: "Renew storage" })).toBeDisabled()
  expect(button("Verify on-chain")).toBeDisabled()
  expect(button("Register and sign")).toBeDisabled()
  expect(button("Edit")).toBeDisabled()
  expect(button("Pause and sign")).toBeDisabled()
  expect(invokeContract).not.toHaveBeenCalled()
  fireEvent.click(button("Connect wallet"))
  await screen.findByText(/Connected with Cosmos Pay/i)
  expect(button("Edit")).toBeEnabled()
  expect(button("Pause and sign")).toBeEnabled()
})

it("uses the same account for two separate transactions and renders the signed return value", async () => {
  for (const [label, method] of [
    ["Renew storage", "extend_ttl"],
    ["Verify on-chain", "agent"],
  ]) {
    const hash = (method === "agent" ? "a" : "b").repeat(64)
    vi.mocked(invokeContract).mockResolvedValueOnce({ hash, returnValue: { ...record, max_price: 25000000n } })
    fireEvent.click(button(label))
    expect(await screen.findByRole("link", { name: /View the transaction/ })).toHaveAttribute("href", txUrl(hash))
    expect(invokeContract).toHaveBeenLastCalledWith(
      MAINNET.registry,
      method,
      [nativeToScVal("demo", { type: "string" })],
      owner,
      sign,
      expect.any(Function),
    )
  }
  expect(invokeContract).toHaveBeenCalledTimes(2)
  expect(screen.getByText("2.5 USDC")).toBeVisible()
})

it("keeps the receipt when the RPC omits the record", async () => {
  const hash = "c".repeat(64)
  vi.mocked(invokeContract).mockResolvedValueOnce({ hash, returnValue: undefined })
  fireEvent.click(button("Verify on-chain"))
  expect(await screen.findByText(/reload the record/)).toBeVisible()
  expect(screen.getByRole("link", { name: /View the transaction/ })).toHaveAttribute("href", txUrl(hash))
})

it("does not report success on wallet rejection", async () => {
  vi.mocked(invokeContract).mockRejectedValueOnce(new Error("rejected"))
  fireEvent.click(button("Renew storage"))
  expect(await screen.findByRole("alert")).toHaveTextContent("wallet did not sign")
  expect(screen.queryByRole("link", { name: /View the transaction/ })).toBeNull()
})

it("keeps the submitted hash on polling failure and prevents another click while pending", async () => {
  const hash = "d".repeat(64)
  let fail!: (error: Error) => void
  const pending = new Promise<never>((_, reject) => {
    fail = reject
  })
  vi.mocked(invokeContract).mockImplementationOnce(async (...args) => {
    args[5]?.(hash)
    return pending
  })
  fireEvent.click(button("Renew storage"))
  await screen.findByRole("link", { name: /View the transaction/ })
  expect(button("Verify on-chain")).toBeDisabled()
  expect(button("Renew storage")).toBeDisabled()
  fail(new Error("timeout"))
  await screen.findByRole("alert")
  expect(screen.getByRole("link", { name: /View the transaction/ })).toHaveAttribute("href", txUrl(hash))
})

it("keeps owner actions disabled when the connected account looks up another owner's record", async () => {
  vi.mocked(readContract).mockImplementation(async (_, method) =>
    method === "proposed_owner" ? null : { ...record, handle: "other", owner: "other-owner" },
  )
  fireEvent.change(screen.getByPlaceholderText("Handle"), { target: { value: "other" } })
  fireEvent.click(button("Look up"))
  expect(await screen.findByText(/Only its owner can edit/)).toBeVisible()
  expect(button("Edit")).toBeDisabled()
  expect(button("Pause and sign")).toBeDisabled()
  expect(button("Verify on-chain")).toBeEnabled()
  expect(invokeContract).not.toHaveBeenCalled()
})
