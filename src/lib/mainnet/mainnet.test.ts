// @vitest-environment node
import { describe, expect, it } from "vitest"
import { xdr } from "stellar-sdk-17"
import { profileArg, sharesArg } from "@/lib/mainnet/contracts"
import { escrowActions, fromUnits, newTaskId, toUnits, TASK_ID, type Escrow } from "@/lib/mainnet/model"
import { contractErrorCode, inclusionFeeFrom } from "@/lib/mainnet/soroban"

const G1 = "GAHJ6CQ7CE5NPXCYV427EW4QUBTFCTNU32FISFP2ZE4HPTQLJVVWY6NE"
const G2 = "GCKX3ITOKX4YE5GDYSJML43CVLDI5G5X57NAZARJ5FHDRW5B64MGLGRK"
const G3 = "GDOL25ZLWEQUTMDFVV3JS3V4ZXKVAG7GMIPPYJ2RJEOLO7YFDVBMRV3F"

describe("USDC amounts", () => {
  it("reads decimal amounts as 7-decimal units", () => {
    expect(toUnits("1")).toBe(10_000_000n)
    expect(toUnits("0.05")).toBe(500_000n)
    expect(toUnits("2,5")).toBe(25_000_000n)
    expect(toUnits("0.0000001")).toBe(1n)
  })

  it("refuses amounts the contracts would not take", () => {
    for (const bad of ["0", "-1", "1.00000001", "abc", "", "1e3"]) expect(() => toUnits(bad), bad).toThrow()
  })

  it("prints units without trailing zeros", () => {
    expect(fromUnits(10_000_000n)).toBe("1")
    expect(fromUnits(25_000_000n)).toBe("2.5")
    expect(fromUnits(1n)).toBe("0.0000001")
  })
})

/** A struct's field names, in the order they are encoded (stellar-sdk 17 XDR is plain JSON-shaped data). */
const fieldNames = (value: xdr.ScVal) =>
  (JSON.parse(JSON.stringify(value)) as { map: { key: { symbol: string } }[] }).map.map((entry) => entry.key.symbol)

describe("contract arguments", () => {
  it("encodes an agent profile as a struct with its fields in byte order", () => {
    const arg = profileArg({
      payout: G1,
      deliveryKey: G3,
      maxPrice: 10_000_000n,
      arbiters: [G2],
      url: "https://agentbrujula.com",
      capabilities: ["research"],
      modelTier: "standard",
      maxTokens: 4096,
    })
    expect(fieldNames(arg)).toEqual([
      "arbiters",
      "capabilities",
      "delivery_key",
      "max_price",
      "max_tokens",
      "model_tier",
      "payout",
      "url",
    ])
  })

  it("encodes escrow shares as structs", () => {
    const arg = sharesArg([{ handle: "research-agent", amount: 500_000n }])
    const shares = JSON.parse(JSON.stringify(arg)) as { vec: { map: { key: { symbol: string } }[] }[] }
    expect(shares.vec.map((share) => share.map.map((entry) => entry.key.symbol))).toEqual([["amount", "handle"]])
  })
})

describe("escrow actions", () => {
  const escrow = (status: Escrow["status"], deadline: number): Escrow => ({
    client: G2,
    arbiter: G3,
    amount: 500_000n,
    payees: [{ handle: "research-agent", payout: G1, amount: 500_000n, delivered: status !== "Funded" }],
    deadline,
    reviewWindow: 3600,
    submittedAt: 0,
    closedAt: 0,
    status,
  })

  it("offers a refund only after the deadline and approval only to the client", () => {
    expect(escrowActions(escrow("Funded", 100), G2, 50)).toEqual([])
    expect(escrowActions(escrow("Funded", 100), G1, 101)).toEqual(["refund_expired"])
    expect(escrowActions(escrow("Submitted", 100), G2, 50)).toEqual(["approve"])
    expect(escrowActions(escrow("Submitted", 100), G1, 50)).toEqual([])
    expect(escrowActions(escrow("Released", 100), G2, 500)).toEqual([])
  })

  it("makes task ids the contract accepts", () => {
    expect(newTaskId()).toMatch(TASK_ID)
    expect(newTaskId()).not.toBe(newTaskId())
  })
})

describe("RPC helpers", () => {
  it("reads the contract error number from a simulation error", () => {
    expect(contractErrorCode("HostError: Error(Contract, #11)\n...")).toBe(11)
    expect(contractErrorCode("txBadAuth")).toBeNull()
  })

  it("offers twice the p99 inclusion fee, between the minimum and the cap", () => {
    expect(inclusionFeeFrom("200")).toBe("400")
    expect(inclusionFeeFrom(undefined)).toBe("100")
    expect(inclusionFeeFrom("10")).toBe("100")
    expect(inclusionFeeFrom("9000000")).toBe("100000")
  })
})
