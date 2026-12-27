import { vi } from "vitest"
import { ok, page } from "@/test/answers"

export const registry = "C" + "A".repeat(55)
export function record(handle: string, active = true) {
  const account = "G" + "A".repeat(55)
  return {
    handle,
    active,
    owner: account,
    payout: account,
    delivery_key: account,
    arbiters: [account],
    capabilities: [],
    max_price_usdc: "2.75",
    reputation: { completed: 20, refunded: 2, disputed: 1 },
  }
}
export function mockRegistry(handles: string[]) {
  const agents = handles.map((h) => record(h))
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      ok(url.endsWith("/config") ? { network: "testnet", registry_contract: registry } : page(agents)),
    ),
  )
}
