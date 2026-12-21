/**
 * The mainnet screen's plain data: amounts, identifiers, the shapes the
 * contracts return and what a client may do with an escrow. No Stellar SDK
 * here, so the screen can use it without loading the SDK up front.
 */

/** USDC has 7 decimals on Stellar. */
const UNIT = 10_000_000n

/** "0.05" → 500000n. Throws on anything that is not a plain positive amount with at most 7 decimals. */
export function toUnits(amount: string): bigint {
  const value = amount.trim().replace(",", ".")
  if (!/^\d{1,12}(\.\d{1,7})?$/.test(value)) throw new Error("Invalid amount")
  const [whole, fraction = ""] = value.split(".")
  const units = BigInt(whole) * UNIT + BigInt(fraction.padEnd(7, "0"))
  if (units <= 0n) throw new Error("Invalid amount")
  return units
}

/** 500000n → "0.05". */
export function fromUnits(units: bigint): string {
  const sign = units < 0n ? "-" : ""
  const abs = units < 0n ? -units : units
  const fraction = (abs % UNIT).toString().padStart(7, "0").replace(/0+$/, "")
  return sign + (abs / UNIT).toString() + (fraction ? "." + fraction : "")
}

export const HANDLE = /^[a-z0-9-]{1,32}$/
export const TASK_ID = /^[A-Za-z0-9_-]{1,64}$/
export const ACCOUNT = /^G[A-Z2-7]{55}$/

/** A new task id: `mn-` and 24 random hex characters. */
export function newTaskId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return "mn-" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}

export type Status = "Funded" | "Submitted" | "Disputed" | "Released" | "Refunded" | "Resolved"

export interface Agent {
  handle: string
  owner: string
  payout: string
  deliveryKey: string
  maxPrice: bigint
  arbiters: string[]
  url: string
  capabilities: string[]
  modelTier: string
  maxTokens: number
  active: boolean
}

export interface Escrow {
  client: string
  arbiter: string
  amount: bigint
  payees: {
    handle: string
    payout: string
    amount: bigint
    delivered: boolean
  }[]
  deadline: number
  reviewWindow: number
  submittedAt: number
  closedAt: number
  status: Status
}

/** What the client can do now, by status and time, the way the contract decides it. */
export function escrowActions(e: Escrow, client: string, now: number): ("approve" | "refund_expired")[] {
  if (e.status === "Funded" && now > e.deadline) return ["refund_expired"]
  if (e.status === "Submitted" && e.client === client && e.payees.length === 1) return ["approve"]
  return []
}

// ── The client's own escrows, remembered in this browser ──────────────────

const listKey = (client: string) => `brujula:mainnet:escrows:${client}`

export function rememberedEscrows(client: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(listKey(client)) ?? "[]")
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string" && TASK_ID.test(id)) : []
  } catch {
    return []
  }
}

export function rememberEscrow(client: string, taskId: string) {
  const list = rememberedEscrows(client).filter((id) => id !== taskId)
  localStorage.setItem(listKey(client), JSON.stringify([taskId, ...list].slice(0, 50)))
}
