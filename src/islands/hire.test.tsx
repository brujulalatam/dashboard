import { render, screen } from "@testing-library/react"
import { agentDestination } from "@/components/agent-record"
import Hire from "@/islands/hire"

const mode = vi.hoisted(() => ({ localDemo: false, testnetPreview: false, realAgents: false }))
const provider = vi.hoisted(() => ({ trustlessWork: true }))
vi.mock("@/lib/local-demo", () => mode)
vi.mock("@/lib/payments/provider", () => provider)
vi.mock("@/islands/providers", () => ({ appIsland: (component: unknown) => component }))
vi.mock("@/lib/navigation", () => ({ useSearchParams: () => new URLSearchParams("agent=research") }))
vi.mock("@/screens/hire", () => ({ default: () => <div>Hire</div> }))
vi.mock("@/screens/payments/hire", () => ({ default: () => <div>Trustless Work</div> }))
vi.mock("@/screens/explore", () => ({
  default: ({ preview }: { preview: boolean }) => <div>{preview ? "Checkout" : "Explore"}</div>,
}))

const page = { lang: "en", pathname: "/hire", search: "?agent=research", address: null } as const

it.each([
  ["pm-planner", "/pm", "/pm"],
  ["knowledge-search", "/knowledge", "/knowledge"],
  ["adr-debate", "/hire?agent=adr-debate", "/debate"],
  ["research", "/hire?agent=research", "/hire"],
])("routes %s from both catalogue and detail in normal builds", (handle, route, before) => {
  for (const [on, destination] of [[true, route], [false, before]] as const) {
    provider.trustlessWork = on
    expect(agentDestination(handle, "catalogue")).toBe(destination)
    expect(agentDestination(handle, "detail")).toBe(destination)
  }
})

it.each([
  [true, "Trustless Work"],
  [false, "Hire"],
])("hires through the payment provider of the build (Trustless Work: %s)", (on, name) => {
  provider.trustlessWork = on
  render(<Hire {...page} />)
  expect(screen.getByText(name)).toBeInTheDocument()
})

it.each(["localDemo", "testnetPreview"] as const)("retains the %s checkout", (flag) => {
  mode[flag] = true
  try {
    expect(agentDestination("pm-planner", "catalogue")).toBe("/explore?agent=pm-planner")
    expect(agentDestination("pm-planner", "detail")).toBe("/hire?agent=pm-planner")
    render(<Hire {...page} />)
    expect(screen.getByText("Checkout")).toBeInTheDocument()
  } finally {
    mode[flag] = false
  }
})
