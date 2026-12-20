import { scValToNative, xdr, StrKey } from "@stellar/stellar-sdk"
import { contract, readEntries, rpcRequest } from "@/lib/evidence-rpc"
import { localDemo } from "@/lib/local-demo"

export const registry = localDemo
  ? "CBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFB6GY"
  : import.meta.env.PUBLIC_REGISTRY_V2_CONTRACT?.trim() ||
    "CAKRB3FZ7AAPT6QAAP4SE3NV44YL2DVSD3YZGT4A2VBSXR2WJBTEWBZC"
export const statuses = ["Funded", "Submitted", "Disputed", "Released", "Refunded", "Resolved"] as const
type Status = (typeof statuses)[number]
type Rep = { completed: number; refunded: number; disputed: number }
type ChainOrder = {
  amount: bigint
  status: [Status]
  funded_at: bigint
  payees: { handle: string; amount: bigint; evidence?: Uint8Array }[]
}
type Raw = {
  contractId: string
  topic: string[]
  value: string
  txHash: string
  inSuccessfulContractCall?: boolean
  id: string
}
export type ActivityEvent = {
  name: string
  subject: string
  hash: string
  body: {
    kind?: string[]
    outcome?: string[]
    handle?: string
    client_amount?: bigint
    agent_amount?: bigint
    amount?: bigint
  }
}
const names = [
  "escrow_funded",
  "evidence_submitted",
  "escrow_rejected",
  "escrow_released",
  "escrow_refunded",
  "escrow_resolved",
  "payment_deferred",
  "payment_claimed",
]
const decode = (s: string) => scValToNative(xdr.ScVal.fromXDR(s, "base64"))
export function decodeActivity(raw: Raw): ActivityEvent | null {
  if (
    raw.inSuccessfulContractCall === false ||
    ![registry, contract].includes(raw.contractId) ||
    raw.topic.length < 2
  )
    return null
  const name = decode(raw.topic[0])
  if (raw.contractId === registry ? name !== "reputation_recorded" : !names.includes(name)) return null
  const subject = decode(raw.topic[1])
  if (typeof subject !== "string" || !/^[0-9a-f]{64}$/i.test(raw.txHash))
    throw Error("Invalid contract event")
  return { name, subject, hash: raw.txHash, body: decode(raw.value) }
}

export async function recent(signal: AbortSignal) {
  const health = await rpcRequest("getHealth", {}, signal)
  const startLedger = Math.max(1, Number(health.oldestLedger), Number(health.latestLedger) - 17279)
  if (!Number.isSafeInteger(startLedger)) throw Error("Invalid ledger range")
  // getEvents can return a short page when the server stops scanning a long
  // range, even if there are newer events. Bound the range independently of
  // the event count. The RPC endLedger is exclusive.
  const latest = Number(health.latestLedger)
  const windows: Promise<ActivityEvent[]>[] = []
  for (let first = startLedger; first <= latest; first += 8640) {
    windows.push(windowEvents(signal, first, first + 8640 <= latest ? first + 8640 : undefined))
  }
  return (await Promise.all(windows)).flat()
}

async function windowEvents(signal: AbortSignal, startLedger: number, endLedger?: number) {
  const events = new Map<string, ActivityEvent>()
  let cursor = ""
  for (let i = 0; i < 20; i++) {
    const page = await rpcRequest(
      "getEvents",
      {
        filters: [{ type: "contract", contractIds: [contract, registry] }],
        ...(!cursor ? { startLedger } : {}),
        ...(endLedger ? { endLedger } : {}),
        pagination: { limit: 200, ...(cursor ? { cursor } : {}) },
      },
      signal,
    )
    if (!Array.isArray(page.events)) throw Error("Invalid event list")
    for (const raw of page.events) {
      const e = decodeActivity(raw)
      if (e) events.set(raw.id, e)
    }
    if (page.events.length < 200) return [...events.values()]
    const next = page.cursor || page.events.at(-1)?.id
    if (!next || next === cursor) break
    cursor = next
  }
  throw Error("Incomplete events")
}

export function reputationChange(
  events: ActivityEvent[],
  close: ActivityEvent | undefined,
  handle: string,
): "Completed" | "Refunded" | "Disputed" | undefined {
  if (!close) return
  const found = events.filter(
    (e) => e.name === "reputation_recorded" && e.subject === handle && e.hash === close.hash,
  )
  if (found.length !== 1) return
  const value = found[0].body.outcome?.[0]
  if (value === "Completed" || value === "Disputed" || value === "Refunded") return value
}
// Same rounding rule as split_by_shares in usdc-escrow-v2.
export function allocations(shares: bigint[], refund: bigint) {
  const total = shares.reduce((n, s) => n + s, 0n)
  if (!shares.length || shares.some((s) => s <= 0n) || refund < 0n || refund > total)
    throw Error("Invalid split")
  const pool = total - refund
  const parts = shares.map((s) => (s * pool) / total)
  const dust = pool - parts.reduce((n, s) => n + s, 0n)
  return parts.map((n, i) => n + (BigInt(i) < dust ? 1n : 0n))
}

// A resolved order can reflect arbitration, mutual agreement or a timeout.
// The stored status alone does not specify the distribution.
export function settlementRefund(status: Status, amount: bigint, close?: ActivityEvent) {
  if (status === "Released") return 0n
  if (status === "Refunded") return amount
  if (status !== "Resolved" || close?.name !== "escrow_resolved") return undefined
  const { client_amount: refund, agent_amount: paid } = close.body
  if (typeof refund !== "bigint" || refund < 0n || refund > amount || paid !== amount - refund)
    return undefined
  return refund
}

export async function activity(signal: AbortSignal, task = "", agent = "") {
  if (!StrKey.isValidContract(registry) || registry === contract) throw Error("Invalid registry")
  const events = await recent(signal)
  const grouped = new Map<string, ActivityEvent[]>()
  for (const e of events) {
    if (e.name === "reputation_recorded") continue
    if (!grouped.has(e.subject)) grouped.set(e.subject, [])
    grouped.get(e.subject)!.push(e)
  }
  const ids = task ? [task] : [...grouped.keys()]
  const entries = await readEntries<ChainOrder>(contract, "Escrow", ids, signal)
  const rows = Array.from(entries, ([id, row]) => {
    const status = row.status[0]
    if (
      !statuses.includes(status) ||
      !Array.isArray(row.payees) ||
      !row.payees.length ||
      BigInt(row.amount) <= 0n
    )
      throw Error("Invalid escrow")
    const history = grouped.get(id) ?? []
    const close = history.find(
      (e) =>
        e.name === "escrow_" + status.toLowerCase() && ["Released", "Refunded", "Resolved"].includes(status),
    )
    const amount = BigInt(row.amount)
    const shares = row.payees.map((p) => {
      if (typeof p.handle !== "string" || BigInt(p.amount) <= 0n) throw Error("Invalid share")
      return {
        handle: p.handle,
        amount: BigInt(p.amount),
        evidence: p.evidence?.length === 32,
        change: reputationChange(events, close, p.handle),
      }
    })
    if (shares.reduce((n, s) => n + s.amount, 0n) !== amount) throw Error("Shares mismatch")
    const refund = settlementRefund(status, amount, close)
    const payouts =
      refund === undefined
        ? undefined
        : allocations(
            shares.map((s) => s.amount),
            refund,
          )
    return { id, status, amount, shares, refund, payouts, history, close, created: Number(row.funded_at) }
  }).sort((a, b) => b.created - a.created || b.id.localeCompare(a.id))
  const handles = new Set(rows.flatMap((r) => r.shares.map((s) => s.handle)))
  if (agent) handles.add(agent)
  const reps = await readEntries<Rep>(registry, "Rep", [...handles], signal)
  for (const r of reps.values()) {
    for (const key of ["completed", "refunded", "disputed"] as const) {
      const n = r[key]
      if (
        (typeof n !== "number" && typeof n !== "bigint") ||
        !Number.isInteger(Number(n)) ||
        n < 0 ||
        n > 0xffffffff
      )
        throw Error("Invalid reputation")
      r[key] = Number(n)
    }
  }
  return { rows, reps, missing: ids.length - rows.length }
}
export type Snapshot = Awaited<ReturnType<typeof activity>>
