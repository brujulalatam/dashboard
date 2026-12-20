// @vitest-environment node
import { expect, it, vi, afterEach } from "vitest"
import { activity, registry, reputationChange, allocations } from "@/lib/public-activity"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
vi.mock("@/lib/local-demo", () => ({ localDemo: true }))
afterEach(() => vi.unstubAllGlobals())

it("reads all six escrow states and Registry V2 outcomes through XDR", async () => {
  const url = pathToFileURL(process.cwd() + "/scripts/")
  const { evidenceLedger } = await import(/* @vite-ignore */ new URL("local-evidence.mjs", url).href)
  const rows = JSON.parse(readFileSync(new URL("catalogue.json", url), "utf8"))
  const agents = rows.map(([handle]: string[]) => ({
    handle,
    delivery_key: "G" + "A".repeat(55),
    reputation: { completed: 12, refunded: 1, disputed: 4 },
  }))
  const ledger = evidenceLedger(agents, registry)
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) =>
    Response.json(ledger.rpc(JSON.parse(String(init.body)))),
  )
  const data = await activity(new AbortController().signal)
  expect(data.rows).toHaveLength(6)
  expect(data.rows[0].shares[0].change).toEqual("Disputed")
  expect(data.reps.get("research-agent")?.completed).toBe(12)
})

it("attributes only one matching registry event to a closure", () => {
  const close = { name: "escrow_released", subject: "job", hash: "abc", body: {} }
  const rep = { name: "reputation_recorded", subject: "alice", hash: "abc", body: { outcome: ["Completed"] } }
  expect(reputationChange([rep], close, "alice")).toBe("Completed")
  expect(reputationChange([rep], close, "bob")).toBeUndefined()
  expect(reputationChange([{ ...rep, hash: "other" }], close, "alice")).toBeUndefined()
  expect(reputationChange([rep, rep], close, "alice")).toBeUndefined()
  expect(reputationChange([], close, "alice")).toBeUndefined()
})

it("keeps team allocations exact including settlement dust and full refunds", () => {
  expect(allocations([10000001n, 10000000n], 10000001n)).toEqual([5000001n, 4999999n])
  expect(allocations([1n, 2n], 3n)).toEqual([0n, 0n])
  expect(() => allocations([1n, 2n], 4n)).toThrow()
})

it("reads recent ledgers even when the first range returned a short page", async () => {
  const requests: { startLedger: number; endLedger?: number }[] = []
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const { method, params } = JSON.parse(String(init.body))
    if (method === "getHealth")
      return Response.json({ id: 1, result: { oldestLedger: 1, latestLedger: 23000 } })
    requests.push(params)
    return Response.json({ id: 1, result: { events: [] } })
  })
  await activity(new AbortController().signal)
  expect(requests.map((p) => [p.startLedger, p.endLedger])).toEqual([
    [5721, 14361],
    [14361, undefined],
  ])
})
