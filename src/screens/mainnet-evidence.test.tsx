import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import MainnetEvidence from "@/screens/mainnet-evidence"
import { prepare, steps, submit, walletAddress, type Prepared } from "@/lib/mainnet-evidence"
import { es } from "@/lib/i18n/es"

vi.mock("@/lib/mainnet-evidence", async (original) => ({
  ...(await original<typeof import("@/lib/mainnet-evidence")>()),
  prepare: vi.fn(),
  submit: vi.fn(),
  walletAddress: vi.fn(),
}))
vi.mock("@/lib/evidence", () => ({ sha256: async () => "ab".repeat(32) }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it("binds each button to its own simulation and blocks signing even with a connected wallet", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("sample")),
  )
  vi.mocked(walletAddress).mockResolvedValue("GCLIENT")
  vi.mocked(prepare).mockImplementation(
    async (step, proof) =>
      ({
        ...proof,
        tx: {} as Prepared["tx"],
        step,
        fee: 1000,
        result: "preview-" + step,
      }) as Prepared,
  )
  const user = userEvent.setup()
  render(<MainnetEvidence />)
  await screen.findByText(/abababab/)
  const buttons = screen.getAllByRole("button", { name: es["attestation.simulate"] })
  expect(buttons).toHaveLength(5)
  for (const button of buttons) expect(button).toBeDisabled()
  await user.type(screen.getByLabelText(es["attestation.contract"]), "CCONTRACT")
  await user.click(screen.getByRole("button", { name: /Cosmos Pay/ }))
  await waitFor(() => expect(buttons[1]).toBeEnabled())
  expect(screen.getByLabelText(es["attestation.contract"])).toHaveValue("CCONTRACT")
  for (const [i, step] of steps.entries()) {
    await user.click(buttons[i])
    expect(prepare).toHaveBeenLastCalledWith(
      step,
      expect.objectContaining({
        contract: "CCONTRACT",
        agent: "GCLIENT",
        source: "GCLIENT",
        task: "brujula-knowledge-search-01",
        passed: true,
        hash: "ab".repeat(32),
      }),
    )
    expect(await screen.findByRole("button", { name: es["attestation.sign"] + " · " + step })).toBeDisabled()
  }
  await user.clear(screen.getByLabelText(es["attestation.task"]))
  expect(screen.queryByText(/preview-/)).not.toBeInTheDocument()
  expect(submit).not.toHaveBeenCalled()
})
