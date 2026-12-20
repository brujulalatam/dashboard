import { render, screen } from "@testing-library/react"
import { agentDestination } from "@/components/agent-record"
import Hire from "@/islands/hire"

const mode = vi.hoisted(() => ({ localDemo: false, testnetPreview: false, realAgents: false }))
vi.mock("@/lib/local-demo", () => mode)
vi.mock("@/islands/providers", () => ({ appIsland: (component: unknown) => component }))
vi.mock("@/lib/navigation", () => ({ useSearchParams: () => new URLSearchParams("agent=research") }))
vi.mock("@/screens/hire", () => ({ default: () => <div>Hire</div> }))
vi.mock("@/screens/explore", () => ({
  default: ({ preview }: { preview: boolean }) => <div>{preview ? "Checkout" : "Explore"}</div>,
}))

const page = { lang: "en", pathname: "/hire", search: "?agent=research", address: null } as const

it.each([
  ["pm-planner", "/pm"],
  ["knowledge-search", "/knowledge"],
  ["adr-debate", "/debate"],
  ["research", "/hire"],
])("routes %s from both catalogue and detail in normal builds", (handle, route) => {
  expect(agentDestination(handle, "catalogue")).toBe(route)
  expect(agentDestination(handle, "detail")).toBe(route)
})

it("keeps real hiring available even with an agent parameter", () => {
  render(<Hire {...page} />)
  expect(screen.getByText("Hire")).toBeInTheDocument()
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
