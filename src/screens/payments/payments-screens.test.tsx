/** The list of payments, one opened from it, and the admins' disputes. */

import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { es } from "@/lib/i18n/es"
import { translate } from "@/lib/i18n/translate"
import { payment, PAYMENT_CONFIG, paymentAt } from "@/test/payment-fixtures"

const nav = vi.hoisted(() => ({ search: "" }))
vi.mock("@/lib/navigation", () => ({ useSearchParams: () => new URLSearchParams(nav.search) }))
vi.mock("@/lib/wallet-auth", () => ({
  walletAuthFetch: (url: string, init: RequestInit) => fetch(url, { ...init, headers: { Authorization: "Bearer x" } }),
}))
vi.mock("react-markdown", () => ({ default: ({ children }: { children: string }) => <div>{children}</div> }))

import Disputes, { clientShare } from "@/screens/payments/disputes"
import Payments from "@/screens/payments/list"

const API = "http://localhost:5050/api/payments"
let answers: Record<string, () => Response>
const requests = vi.fn()

beforeEach(() => {
  nav.search = ""
  requests.mockClear()
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    requests(url, init)
    return answers[`${init.method ?? "GET"} ${url}`]?.() ?? Response.json({ detail: { code: "not_found", message: "" } }, { status: 404 })
  })
})
afterEach(() => vi.unstubAllGlobals())

describe("the client's payments", () => {
  it("lists each one with its state and links to it", async () => {
    answers = { [`GET ${API}?limit=100`]: () => Response.json({ payments: [paymentAt("delivered"), payment({ id: "pay-2" })] }) }
    render(<Payments />)
    const [first] = await screen.findAllByRole("link", { name: /competitive-intel/ })
    expect(first).toHaveAttribute("href", `/escrows?payment=${payment().id}`)
    expect(screen.getByText(es["payment.state.review"])).toBeInTheDocument()
    expect(screen.getByText(es["payment.state.unpaid"])).toBeInTheDocument()
  })

  it("opens the one in the address", async () => {
    const paid = paymentAt("released", { outcome: "paid" })
    nav.search = `?payment=${paid.id}`
    answers = {
      [`GET ${API}/${paid.id}`]: () => Response.json(paid),
      [`GET ${API}/config`]: () => Response.json(PAYMENT_CONFIG),
    }
    render(<Payments />)
    expect(await screen.findByRole("heading", { name: es["payment.released.title"] })).toBeInTheDocument()
  })

  it("says when a payment is not this wallet's", async () => {
    nav.search = "?payment=pay-somebody"
    answers = { [`GET ${API}/config`]: () => Response.json(PAYMENT_CONFIG) }
    render(<Payments />)
    expect(await screen.findByText(es["payment.error.not_found"])).toBeInTheDocument()
  })
})

describe("disputes", () => {
  const disputed = paymentAt("disputed", {
    output: "The delivery",
    dispute: { kind: "quality", reason: "Only one competitor", note: "", opened_at: 1_798_000_400 },
  })

  it("splits the money as the admin decides", async () => {
    answers = {
      "GET /api/payments/disputes": () => Response.json({ payments: [disputed] }),
      [`POST /api/payments/${disputed.id}/decision`]: () => Response.json(paymentAt("resolved", { outcome: "split", client_amount_usdc: "0.2" })),
    }
    render(<Disputes signedIn path="/disputes" />)
    expect(await screen.findByText(/Only one competitor/)).toBeInTheDocument()
    await userEvent.click(screen.getByLabelText(es["disputes.choice.split"]))
    const send = screen.getByRole("button", { name: es["disputes.send"] })
    await userEvent.type(screen.getByLabelText(translate("es", "disputes.amount", { amount: "0.5" })), "0,2")
    expect(send).toBeDisabled()
    await userEvent.type(screen.getByLabelText(es["disputes.note"]), "It covers part of it")
    expect(screen.getByText(/0\.2 USDC para el cliente y 0\.3 USDC/)).toBeInTheDocument()
    await userEvent.click(send)
    expect(await screen.findByText(es["disputes.done"])).toBeInTheDocument()
    const [, init] = requests.mock.lastCall as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({ client_amount_usdc: "0.2", note: "It covers part of it" })
  })

  it("leaves a refund the server is making alone", async () => {
    const automatic = paymentAt("disputed", { dispute: { kind: "deadline", reason: "", note: "", opened_at: 1 } })
    answers = { "GET /api/payments/disputes": () => Response.json({ payments: [automatic] }) }
    render(<Disputes signedIn path="/disputes" />)
    expect(await screen.findByText(es["disputes.automatic"])).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: es["disputes.send"] })).not.toBeInTheDocument()
  })

  it("is closed to people who are not admins, and asks visitors to sign in", async () => {
    answers = { "GET /api/payments/disputes": () => Response.json({ detail: "forbidden" }, { status: 403 }) }
    const { unmount } = render(<Disputes signedIn path="/disputes" />)
    expect(await screen.findByText(es["disputes.adminsOnly"])).toBeInTheDocument()
    unmount()
    requests.mockClear()
    render(<Disputes signedIn={false} path="/disputes" />)
    expect(screen.getByRole("link", { name: new RegExp(es["cr.signIn"]) })).toBeInTheDocument()
    expect(requests).not.toHaveBeenCalled()
  })

  it.each([
    ["client", "", "0.5"],
    ["agent", "", "0"],
    ["split", "0.2", "0.2"],
    ["split", "0,25", "0.25"],
    ["split", "0.5", null],
    ["split", "0", null],
    ["split", "abc", null],
  ] as const)("%s with '%s' gives the client %s", (choice, typed, share) => {
    expect(clientShare(choice, "0.5", typed)).toBe(share)
  })
})
