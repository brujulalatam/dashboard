import { createHash } from "node:crypto"
import { Address, scValToNative, nativeToScVal, xdr } from "@stellar/stellar-sdk"
const { sandboxContract, units } = await import(new URL("../src/lib/escrow-demo.ts", import.meta.url))

const names = {
  Funded: "escrow_funded",
  Submitted: "evidence_submitted",
  Disputed: "escrow_rejected",
  Released: "escrow_released",
  Refunded: "escrow_refunded",
  Resolved: "escrow_resolved",
}
const encode = (v) => v.toXDR("base64")
const symbol = (s) => encode(xdr.ScVal.scvSymbol(s))
const fakeHash = (s) => createHash("sha256").update(s).digest("hex")

// Explicit projection. Never put private orders, briefs or archives in public RPC responses.
export function publicLedger(agents, registry, sample, deliver) {
  const records = new Map()
  const events = []
  const agent = (h) => agents.find((a) => a.handle === h)
  const stamp = () => Math.floor(Date.now() / 1000)
  function event(contractId, name, subject, body, txHash, at) {
    const id = String(events.length + 1)
    events.push({
      id,
      ledger: Number(id) + 1,
      type: "contract",
      contractId,
      ledgerClosedAt: new Date(at * 1000).toISOString(),
      inSuccessfulContractCall: true,
      txHash,
      topic: [symbol(name), encode(xdr.ScVal.scvString(subject))],
      value: encode(nativeToScVal(body)),
    })
  }
  function publish(o, kind = "", hash, at = stamp()) {
    const id = o.task_id
    const tx = hash || fakeHash(id + o.status)
    const prev = records.get(id)
    const payees = o.shares.map((s) => {
      const d = o.deliveries.find((item) => item.handle === s.handle)
      return {
        handle: s.handle,
        amount: units(s.amount_usdc),
        evidence: d ? Buffer.from(d.evidence_hash, "hex") : null,
      }
    })
    const amount = units(o.amount_usdc)
    const final = ["Released", "Refunded", "Resolved"].includes(o.status)
    records.set(id, {
      amount,
      status: [o.status],
      payees,
      funded_at: prev?.funded_at ?? at,
      closed_at: final ? at : 0,
      deadline: o.deadline_unix,
      review_window: o.review_window_seconds,
    })
    if (o.status === "Submitted") {
      for (const p of payees)
        event(sandboxContract, names.Submitted, id, { handle: p.handle, evidence_hash: p.evidence }, tx, at)
      return
    }
    if (final) {
      const outcome =
        o.status === "Refunded" ? "Refunded" : o.status === "Resolved" ? "Disputed" : "Completed"
      for (const p of payees)
        event(
          registry,
          "reputation_recorded",
          p.handle,
          { outcome: [outcome], ...agent(p.handle).reputation },
          tx,
          at,
        )
    }
    const body =
      o.status === "Resolved"
        ? { kind: [kind], client_amount: units(o.refund), agent_amount: amount - units(o.refund) }
        : kind
          ? { amount, kind: [kind] }
          : { amount }
    event(sandboxContract, names[o.status], id, body, tx, at)
  }

  // Historical examples are already included in the catalogue's starting counters.
  const examples = [
    ["Funded", "trend-watcher"],
    ["Submitted", "competitive-intel"],
    ["Disputed", "adr-debate"],
    ["Released", "research-agent"],
    ["Refunded", "content-writer"],
    ["Resolved", "pm-planner"],
  ]
  for (const [i, [status, handle]] of examples.entries()) {
    const task_id = "v2-" + String(i + 1).padStart(24, "0")
    const at = stamp() - (6 - i) * 7200
    const o = {
      task_id,
      status: "Funded",
      shares: [{ handle, amount_usdc: "1.25" }],
      amount_usdc: "1.25",
      deliveries: [],
      deadline_unix: at + (status === "Funded" ? 86400 : 3600),
      review_window_seconds: 86400,
      refund: "0",
    }
    publish(o, "", null, at)
    if (status === "Funded") continue
    if (status !== "Refunded") {
      o.deliveries = [
        status === "Released"
          ? sample
          : deliver(task_id, agent(handle), JSON.stringify({ demo: true, handle })),
      ]
      o.status = "Submitted"
      publish(o, "", null, at + 600)
      if (status === "Submitted") continue
    }
    if (["Disputed", "Resolved"].includes(status)) {
      o.status = "Disputed"
      publish(o, "", null, at + 900)
      if (status === "Disputed") continue
    }
    o.status = status
    o.refund = status === "Resolved" ? "0.5" : status === "Refunded" ? "1.25" : "0"
    publish(o, status === "Resolved" ? "Arbiter" : status === "Released" ? "Approved" : "", null, at + 4000)
  }
  function rpc(body) {
    const { method, params } = body
    const result = (data) => ({ jsonrpc: "2.0", id: body.id, result: data })
    const latestLedger = events.length + 1
    if (method === "getHealth") return result({ status: "healthy", oldestLedger: 1, latestLedger })
    if (method === "getEvents") {
      const start = Number(params.pagination.cursor || 0)
      const page = events
        .filter((e) => e.ledger >= (params.startLedger ?? 1) && Number(e.id) > start)
        .slice(0, params.pagination.limit)
      return result({ events: page, latestLedger, cursor: page.at(-1)?.id || String(start) })
    }
    if (method !== "getLedgerEntries" || !params.keys.length || params.keys.length > 100)
      throw Error("Invalid request")
    const entries = []
    for (const key of params.keys) {
      const data = xdr.LedgerKey.fromXDR(key, "base64").contractData()
      const [kind, id] = scValToNative(data.key())
      const address = Address.fromScAddress(data.contract()).toString()
      const value =
        address === sandboxContract && kind === "Escrow"
          ? records.get(id)
          : address === registry && kind === "Rep"
            ? agent(id)?.reputation
            : null
      if (!value) continue
      const entry = xdr.LedgerEntryData.contractData(
        new xdr.ContractDataEntry({
          ext: new xdr.ExtensionPoint(0),
          contract: data.contract(),
          key: data.key(),
          durability: data.durability(),
          val: nativeToScVal(value),
        }),
      )
      entries.push({ key, xdr: encode(entry), lastModifiedLedgerSeq: latestLedger })
    }
    return result({ entries, latestLedger })
  }
  return { publish, rpc }
}
