/** One payment on screen: the signatures in a row, the agent's run, the review and the ways it can end. */

import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { readActiveEscrow } from "@/lib/active-escrow"
import { onBalanceChange } from "@/lib/balance-cache"
import { es } from "@/lib/i18n/es"
import { translate, type Key, type Vars } from "@/lib/i18n/translate"
import { PaymentError } from "@/lib/payments/api"
import type { Payment, Step, WorkEvent } from "@/lib/payments/types"
import { CLIENT, CONTRACT, envelopeFor, OTHER, PAYMENT_CONFIG, paymentAt, scval, signedWith } from "@/test/payment-fixtures"

const api = vi.hoisted(() => ({
  buildStep: vi.fn(),
  submitStep: vi.fn(),
  runAgent: vi.fn(),
  readPayment: vi.fn(),
  readZip: vi.fn(),
}))
const wallet = vi.hoisted(() => ({ signTransaction: vi.fn() }))
const contract = vi.hoisted(() => ({ requireKnownCode: vi.fn(), requireRegisteredAgent: vi.fn() }))
vi.mock("@/lib/payments/api", async (original) => ({ ...(await original<object>()), ...api }))
vi.mock("@/lib/wallet", () => wallet)
vi.mock("@/lib/payments/contract", () => contract)
vi.mock("react-markdown", () => ({ default: ({ children }: { children: string }) => <div>{children}</div> }))

import { PaymentPanel } from "@/screens/payments/payment-panel"

const t = (key: Key, vars?: Vars) => translate("es", key, vars)
/** Where each signed step leaves the payment. */
const AFTER: Record<Step, Payment["status"]> = {
  deploy: "deployed",
  fund: "funded",
  approve: "approved",
  release: "released",
  dispute: "disputed",
}
const button = (name: string) => screen.findByRole("button", { name })
let onLedger: Payment

function open(payment: Payment, start = false) {
  onLedger = payment
  return render(<PaymentPanel initial={payment} config={PAYMENT_CONFIG} start={start} />)
}

beforeEach(() => {
  vi.resetAllMocks()
  sessionStorage.clear()
  api.buildStep.mockImplementation(async (id: string, step: Step) => ({ step, unsigned_xdr: envelopeFor(step, onLedger), id }))
  api.submitStep.mockImplementation(async () => {
    const [, step, reason] = api.buildStep.mock.lastCall as [string, Step, string?]
    onLedger = paymentAt(AFTER[step], {
      ...(step === "dispute" && { dispute: { kind: "quality", reason: reason!, note: "", opened_at: 1_798_000_400 } }),
    })
    return onLedger
  })
  api.readPayment.mockImplementation(async () => onLedger)
  wallet.signTransaction.mockImplementation(async (xdr: string) => signedWith(CLIENT, xdr))
})

describe("hiring", () => {
  it("signs the contract and the deposit in a row, runs the agent and shows the delivery", async () => {
    let finish = (_: Payment) => {}
    api.runAgent.mockImplementation(async (_id: string, onEvent: (event: WorkEvent) => void) => {
      onEvent({ type: "log", message: "", data: { stage: "recording" } })
      return new Promise<Payment>((resolve) => (finish = resolve))
    })
    const balanceMoved = vi.fn()
    const stop = onBalanceChange(balanceMoved)
    open(paymentAt("draft"), true)

    expect(await screen.findByText(t("payment.now.recording"))).toBeInTheDocument()
    expect(balanceMoved).toHaveBeenCalledTimes(1)
    stop()
    expect(api.buildStep.mock.calls.map(([, step]) => step)).toEqual(["deploy", "fund"])
    expect(wallet.signTransaction).toHaveBeenCalledTimes(2)
    expect(readActiveEscrow()).toMatchObject({ stage: "working", amount: "0.5" })

    finish(paymentAt("delivered"))
    expect(await screen.findByText(/Acme is cheaper/)).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: es["payment.delivered.title"] })).toBeInTheDocument()
    expect(readActiveEscrow()?.stage).toBe("review")
  })

  it("says which signature the wallet is asking for", async () => {
    wallet.signTransaction.mockReturnValue(new Promise(() => {}))
    open(paymentAt("deployed"), true)
    expect(await screen.findByText(t("payment.signature", { n: 2, total: 2 }))).toBeInTheDocument()
    expect(screen.getByText(t("payment.sign.fund", { amount: "0.5" }))).toBeInTheDocument()
  })

  it("stops at a cancelled signature and goes on from the same step", async () => {
    api.runAgent.mockResolvedValue(paymentAt("delivered"))
    wallet.signTransaction
      .mockImplementationOnce(async (xdr: string) => signedWith(CLIENT, xdr))
      .mockRejectedValueOnce({ code: -4, message: "The user rejected this request." })
    open(paymentAt("draft"), true)

    expect(await screen.findByText(es["payment.error.cancelled"])).toBeInTheDocument()
    expect(api.submitStep).toHaveBeenCalledTimes(1)
    await userEvent.click(await button(t("payment.action.fund", { amount: "0.5" })))
    expect(await screen.findByText(/Acme is cheaper/)).toBeInTheDocument()
    expect(api.buildStep.mock.calls.map(([, step]) => step)).toEqual(["deploy", "fund", "fund"])
  })

  it.each(["Your wallet is on Mainnet. Brújula runs on Testnet.", "Switch your wallet to Stellar Testnet"])("says which network to use when the wallet answers %s", async (message) => {
    wallet.signTransaction.mockRejectedValue(new Error(message))
    open(paymentAt("deployed"), true)
    expect(await screen.findByText(es["payment.error.wrong_network"])).toBeInTheDocument()
    expect(api.submitStep).not.toHaveBeenCalled()
  })

  it("never opens the wallet for a transaction that is not the agreed one", async () => {
    api.buildStep.mockImplementation(async () => ({
      unsigned_xdr: envelopeFor("fund", onLedger, (parts) => (parts.args[2] = scval.i128(900_000_000n))),
    }))
    open(paymentAt("deployed"), true)
    expect(await screen.findByText(es["payment.error.unexpected_transaction"])).toBeInTheDocument()
    expect(wallet.signTransaction).not.toHaveBeenCalled()
    expect(api.submitStep).not.toHaveBeenCalled()
  })

  it("never deposits in a contract that runs other code", async () => {
    contract.requireKnownCode.mockRejectedValue(new PaymentError("unexpected_transaction", "unknown code"))
    open(paymentAt("deployed"), true)
    expect(await screen.findByText(es["payment.error.unexpected_transaction"])).toBeInTheDocument()
    expect(contract.requireKnownCode).toHaveBeenCalledWith(CONTRACT)
    expect(wallet.signTransaction).not.toHaveBeenCalled()
  })

  it.each(["draft", "deployed"] as const)("signs nothing for a %s payment that would pay another account", async (status) => {
    contract.requireRegisteredAgent.mockRejectedValue(new PaymentError("unexpected_transaction", "other accounts"))
    open(paymentAt(status), true)
    expect(await screen.findByText(es["payment.error.unexpected_transaction"])).toBeInTheDocument()
    expect(wallet.signTransaction).not.toHaveBeenCalled()
  })

  it.each([
    ["amount", { amount_usdc: "5" }],
    ["receiver", { roles: { ...paymentAt("deployed").roles, receiver: OTHER.publicKey() } }],
  ])("asks for no more signatures when the API answers with another %s", async (_, over) => {
    api.submitStep.mockImplementation(async () => (onLedger = paymentAt("deployed", over)))
    open(paymentAt("draft"), true)
    expect(await screen.findByText(es["payment.error.unexpected_transaction"])).toBeInTheDocument()
    expect(wallet.signTransaction).toHaveBeenCalledTimes(1)
    expect(api.buildStep.mock.calls.map(([, step]) => step)).toEqual(["deploy"])
  })

  it("does not send what another account signed", async () => {
    wallet.signTransaction.mockImplementation(async (xdr: string) => signedWith(OTHER, xdr))
    open(paymentAt("deployed"), true)
    expect(await screen.findByText(es["payment.error.wrong_wallet"])).toBeInTheDocument()
    expect(api.submitStep).not.toHaveBeenCalled()
  })

  it("starts the agent of a payment that was left right after the deposit", async () => {
    api.runAgent.mockResolvedValue(paymentAt("delivered"))
    open(paymentAt("funded"))
    expect(await screen.findByText(/Acme is cheaper/)).toBeInTheDocument()
    expect(wallet.signTransaction).not.toHaveBeenCalled()
  })

  it("follows along when the agent already started somewhere else", async () => {
    api.runAgent.mockRejectedValue(new PaymentError("already_started", "", 409))
    api.readPayment.mockResolvedValue(paymentAt("funded", { work: "running" }))
    open(paymentAt("funded"))
    await waitFor(() => expect(api.readPayment).toHaveBeenCalled())
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(api.runAgent).toHaveBeenCalledTimes(1)
  })
})

describe("the review", () => {
  it("approves and releases with two signatures", async () => {
    open(paymentAt("delivered"))
    await userEvent.click(await button(t("payment.action.pay", { amount: "0.5" })))
    expect(await screen.findByRole("heading", { name: es["payment.released.title"] })).toBeInTheDocument()
    expect(api.buildStep.mock.calls.map(([, step]) => step)).toEqual(["approve", "release"])
    // 0.5 USDC minus 0.3%.
    expect(screen.getByText(/0\.4985 USDC/)).toBeInTheDocument()
  })

  it("asks only for the release when the approval was already signed", async () => {
    open(paymentAt("approved"))
    await userEvent.click(await button(t("payment.action.release", { amount: "0.5" })))
    expect(await screen.findByRole("heading", { name: es["payment.released.title"] })).toBeInTheDocument()
    expect(api.buildStep.mock.calls.map(([, step]) => step)).toEqual(["release"])
  })

  it("opens a dispute with the client's reason", async () => {
    open(paymentAt("delivered"))
    await userEvent.click(await button(es["payment.action.dispute"]))
    const send = await button(es["payment.dispute.send"])
    expect(send).toBeDisabled()
    await userEvent.type(screen.getByLabelText(es["payment.dispute.label"]), "It only covers one competitor")
    await userEvent.click(send)
    expect(await screen.findByRole("heading", { name: es["payment.disputed.title"] })).toBeInTheDocument()
    expect(api.buildStep).toHaveBeenCalledWith(onLedger.id, "dispute", "It only covers one competitor")
    expect(screen.getByText(/It only covers one competitor/)).toBeInTheDocument()
    expect(readActiveEscrow()?.stage).toBe("disputed")
  })

  it("says when the agent is paid without an answer, only if that is on", () => {
    const { unmount } = open(paymentAt("delivered"))
    expect(screen.getByText(t("payment.delivered.body", { agent: "competitive-intel" }))).toBeInTheDocument()
    unmount()
    open(paymentAt("delivered", { review_ends_at: 1_798_086_700 }))
    expect(screen.getByText(/se le paga igual/)).toBeInTheDocument()
  })
})

describe("how it ends", () => {
  it.each([
    ["refunded", { outcome: "refunded", client_amount_usdc: "0.5" }, "payment.refunded.title", /0\.4985 USDC/],
    ["split", { outcome: "split", client_amount_usdc: "0.2" }, "payment.split.title", /0\.1994 USDC/],
    ["paid", { outcome: "paid", client_amount_usdc: "0" }, "payment.released.title", /0\.4985 USDC/],
  ] as [string, Partial<Payment>, Key, RegExp][])("a decision that ends %s", (_, over, title, amount) => {
    open(paymentAt("resolved", over))
    expect(screen.getByRole("heading", { name: t(title) })).toBeInTheDocument()
    expect(screen.getByText(amount)).toBeInTheDocument()
    // Reading an old payment does not bring back the bar that follows an open one.
    expect(readActiveEscrow()).toBeNull()
  })
})
