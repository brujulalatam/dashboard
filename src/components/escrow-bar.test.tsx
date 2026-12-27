import { act, render, screen } from "@testing-library/react"
import { EscrowBar } from "@/components/escrow-bar"
import { setActiveEscrow, updateEscrowStage } from "@/lib/active-escrow"
import { es } from "@/lib/i18n/es"

const nav = vi.hoisted(() => ({ path: "/agentes" }))
vi.mock("@/lib/navigation", () => ({ usePathname: () => nav.path }))

const open = (href?: string) =>
  setActiveEscrow({ taskId: "pay-1234", agent: "trend-watch", amount: "0.2", stage: "review", href, startedAt: 1 })

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  nav.path = "/agentes"
})

it("follows a payment to its own page, and stops calling the money locked once it ends", () => {
  open("/escrows?payment=pay-1234")
  render(<EscrowBar />)
  expect(screen.getByRole("link", { name: es["escrowBar.details"] })).toHaveAttribute("href", "/escrows?payment=pay-1234")
  expect(screen.getByText(es["escrowBar.review"])).toHaveClass("active")
  expect(screen.getByText(es["escrowBar.settled"])).not.toHaveClass("active")
  expect(screen.getByText(new RegExp(es["escrowBar.amount"]))).toBeInTheDocument()
  expect(screen.queryByRole("button")).not.toBeInTheDocument()

  act(() => updateEscrowStage("settled"))
  expect(screen.queryByText(new RegExp(es["escrowBar.amount"]))).not.toBeInTheDocument()
  expect(screen.getByRole("button", { name: es["common.close"] })).toBeInTheDocument()
})

it("stays out of the screens that already show the payment", () => {
  nav.path = "/escrows"
  open("/escrows?payment=pay-1234")
  const { container } = render(<EscrowBar />)
  expect(container).toBeEmptyDOMElement()
})
