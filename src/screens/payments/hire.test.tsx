import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { es } from "@/lib/i18n/es"
import { translate } from "@/lib/i18n/translate"
import { PaymentError } from "@/lib/payments/api"
import type { Listing } from "@/lib/registry"
import { CLIENT, payment, PAYMENT_CONFIG } from "@/test/payment-fixtures"

const api = vi.hoisted(() => ({ readConfig: vi.fn(), createPayment: vi.fn() }))
const funds = vi.hoisted(() => ({ readFunds: vi.fn(), getTestUsdc: vi.fn() }))
const nav = vi.hoisted(() => ({ search: "" }))
const catalogue = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock("@/lib/payments/api", async (original) => ({ ...(await original<object>()), ...api }))
vi.mock("@/lib/payments/usdc", () => ({ canGetTestUsdc: true, ...funds }))
vi.mock("@/lib/wallet", () => ({ getSavedWallet: () => CLIENT.publicKey(), signTransaction: vi.fn() }))
vi.mock("@/lib/navigation", () => ({ useSearchParams: () => new URLSearchParams(nav.search) }))
vi.mock("@/lib/use-catalogue", () => ({ useCatalogue: () => catalogue.value }))
vi.mock("@/screens/payments/payment-panel", async (original) => ({
  ...(await original<object>()),
  PaymentPanel: ({ initial, start }: { initial: { id: string }; start: boolean }) => <p>{`panel ${initial.id} ${start}`}</p>,
}))

import HirePayment, { hireable } from "@/screens/payments/hire"

function agent(id: string, active = true, price = "0.5"): Listing {
  return {
    id,
    name: id,
    description: `${id} does things`,
    available: active,
    record: {
      handle: id, owner: "", payout: "", delivery_key: "", arbiters: [], capabilities: [], active,
      max_price_usdc: price, reputation: { completed: 3, refunded: 0, disputed: 0 },
    },
  }
}
const submit = (amount = "0.5") => screen.findByRole("button", { name: translate("es", "payment.hire.submit", { amount }) })

beforeEach(() => {
  vi.resetAllMocks()
  nav.search = ""
  window.history.replaceState(null, "", "/hire")
  catalogue.value = { skills: [agent("competitive-intel"), agent("trend-watch", true, "0.2"), agent("writer")], loading: false, retry: vi.fn() }
  api.readConfig.mockResolvedValue(PAYMENT_CONFIG)
  funds.readFunds.mockResolvedValue({ active: true, trustline: true, usdc: 20_000_000n })
})

it("offers only active agents the server can deliver for", () => {
  const skills = [agent("competitive-intel"), agent("trend-watch", false), agent("writer"), { ...agent("x"), record: undefined }]
  expect(hireable(skills, PAYMENT_CONFIG).map((s) => s.id)).toEqual(["competitive-intel"])
})

it("agrees the payment for the chosen agent and hands over to the panel", async () => {
  nav.search = "?agent=trend-watch"
  api.createPayment.mockResolvedValue(payment({ agent: "trend-watch", amount_usdc: "0.2" }))
  render(<HirePayment />)
  const hire = await submit("0.2")
  expect(screen.getByRole("radio", { name: /trend-watch/ })).toBeChecked()
  expect(screen.queryByRole("radio", { name: /writer/ })).not.toBeInTheDocument()
  expect(hire).toBeDisabled()

  await userEvent.type(screen.getByLabelText(es["payment.hire.what"]), "  What is trending  ")
  await userEvent.click(hire)
  expect(await screen.findByText(`panel ${payment().id} true`)).toBeInTheDocument()
  expect(api.createPayment).toHaveBeenCalledWith("trend-watch", "What is trending")
  expect(window.location.pathname + window.location.search).toBe(`/escrows?payment=${payment().id}`)
})

it.each([
  ["costs more than the button said", { amount_usdc: "0.6" }],
  ["is for another agent", { agent: "trend-watch" }],
])("asks for no signature when what the API agreed %s", async (_, over) => {
  api.createPayment.mockResolvedValue(payment(over))
  render(<HirePayment />)
  await userEvent.type(await screen.findByLabelText(es["payment.hire.what"]), "Anything")
  await userEvent.click(await submit())
  expect(await screen.findByText(es["payment.error.price_changed"])).toBeInTheDocument()
  expect(screen.queryByText(/^panel/)).not.toBeInTheDocument()
})

it("does not hire without enough USDC, and helps to get some on testnet", async () => {
  funds.readFunds.mockResolvedValueOnce({ active: true, trustline: false, usdc: 0n })
  funds.getTestUsdc.mockResolvedValue(undefined)
  render(<HirePayment />)
  await userEvent.type(await screen.findByLabelText(es["payment.hire.what"]), "Anything")
  const get = await screen.findByRole("button", { name: es["payment.hire.getUsdc"] })
  expect(await submit()).toBeDisabled()
  await userEvent.click(get)
  await waitFor(async () => expect(await submit()).toBeEnabled())
  expect(funds.getTestUsdc).toHaveBeenCalledWith(CLIENT.publicKey(), 50_000_000n)
})

it("keeps the form when the API refuses, and says why", async () => {
  api.createPayment.mockRejectedValue(new PaymentError("wallet_not_approved", "", 403))
  render(<HirePayment />)
  await userEvent.type(await screen.findByLabelText(es["payment.hire.what"]), "Anything")
  await userEvent.click(await submit())
  expect(await screen.findByText(es["payment.error.not_approved"])).toBeInTheDocument()
  expect(screen.getByLabelText(es["payment.hire.what"])).toHaveValue("Anything")
})

it.each([
  ["payments are off", { enabled: false, agents: [] }, "payment.off.title"],
  ["the server is on another network", { network: "public" }, "payment.off.title"],
  ["no agent is set up", { agents: [] }, "payment.noAgents.title"],
] as const)("says so when %s", async (_, over, title) => {
  api.readConfig.mockResolvedValue({ ...PAYMENT_CONFIG, ...over })
  render(<HirePayment />)
  expect(await screen.findByText(es[title])).toBeInTheDocument()
})
