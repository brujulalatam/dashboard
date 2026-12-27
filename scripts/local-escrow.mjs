import { randomBytes } from "node:crypto"
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk"
const { sandboxNetwork, sandboxContract, units, envelope, allowed } = await import(
  new URL("../src/lib/escrow-demo.ts", import.meta.url)
)
const { deliver } = await import(new URL("local-evidence.mjs", import.meta.url))
const usdc = (n) => String(n / 10000000n) + "." + String(n % 10000000n).padStart(7, "0")
const now = () => Math.floor(Date.now() / 1000)
const validWindow = (v, days) => Number.isInteger(v) && v >= 60 && v <= days * 86400

export function simulator(agents, ledger) {
  const accounts = new Map()
  const pending = new Map()
  const lookup = (h) => agents.find((a) => a.handle === h)
  return function handle(client, method, path, body, send, res) {
    if (!accounts.has(client)) accounts.set(client, { balance: 1000000000n, seq: 0, orders: new Map() })
    const account = accounts.get(client)
    const seq = String(account.seq)
    const orders = account.orders
    const time = now()
    for (const [k, v] of pending) if (v.exp <= time) pending.delete(k)
    for (const o of orders.values()) o.now = time + o.offset
    const [, , , , id, operation] = path.split("/")
    const order = orders.get(id)
    const post = method === "POST"
    if (!post && path === "/api/v2/escrows")
      return send(200, {
        items: Array.from(orders.values()).reverse(),
        total: orders.size,
        limit: 100,
        offset: 0,
        balance: usdc(account.balance),
        escrow_contract: sandboxContract,
      })
    if (!post && order) return send(200, { task_id: id, escrow: order, deliveries: order.deliveries })
    function build(o, terms, reason) {
      const tx = envelope(client, o.task_id, seq, o.deadline_unix, terms, reason)
      pending.set(tx.hash().toString("hex"), { client, seq, o, terms, reason, exp: time + 120 })
      return send(200, {
        task_id: o.task_id,
        amount_usdc: o.amount_usdc,
        deadline_unix: o.deadline_unix,
        review_window_seconds: o.review_window_seconds,
        source: client,
        sequence: seq,
        contract_id: sandboxContract,
        network_passphrase: sandboxNetwork,
        unsigned_xdr: tx.toXDR(),
        function: typeof terms === "string" ? terms : "create_escrow",
        other_signers: [],
      })
    }
    function settle(o, status, refund) {
      const total = units(o.amount_usdc)
      const pool = total - refund
      const amounts = o.shares.map((s) => (pool * units(s.amount_usdc)) / total)
      const dust = pool - amounts.reduce((a, b) => a + b, 0n)
      o.payouts = amounts.map((n, i) => usdc(n + (i < dust ? 1n : 0n)))
      account.balance += refund
      o.refund = usdc(refund)
      for (const s of o.shares)
        lookup(s.handle).reputation[
          o.status === "Disputed" ? "disputed" : status === "Refunded" ? "refunded" : "completed"
        ]++
      o.status = status
    }
    if (post && path === "/api/v2/escrows") {
      const { task, arbiter, deadline_seconds, review_window_seconds } = body
      // The API names the agent of a share; the contract, and the order kept here, its handle.
      const shares = body.shares?.map?.(({ agent, amount_usdc }) => ({ handle: agent, amount_usdc }))
      if (
        !task.trim() ||
        task.length > 20000 ||
        !validWindow(deadline_seconds, 90) ||
        !validWindow(review_window_seconds, 30) ||
        !Array.isArray(shares) ||
        !shares.length ||
        shares.length > 10 ||
        new Set(shares.map((s) => s.handle)).size !== shares.length ||
        arbiter === client
      )
        return send(400)
      let amount = 0n
      for (const s of shares) {
        const a = lookup(s.handle)
        const n = units(s.amount_usdc)
        if (
          !a?.active ||
          a.handle.startsWith("e2e-") ||
          !a.arbiters.includes(arbiter) ||
          typeof s.amount_usdc !== "string" ||
          n <= 0n ||
          n > units(a.max_price_usdc)
        )
          return send(400)
        amount += n
      }
      if (amount > account.balance) return send(409)
      const terms = { task, shares, arbiter, deadline_seconds, review_window_seconds }
      return build(
        {
          ...terms,
          client,
          task_id: "v2-" + randomBytes(12).toString("hex"),
          deadline_unix: time + deadline_seconds,
          amount_usdc: usdc(amount),
          status: "Funded",
          offset: 0,
          closes: 0,
          deliveries: [],
          refund: "0",
          history: [],
        },
        terms,
      )
    }
    if (post && path === "/api/v2/transactions") {
      const tx = TransactionBuilder.fromXDR(body.signed_xdr, sandboxNetwork)
      const hash = tx.hash().toString("hex")
      const item = pending.get(hash)
      if (
        !item ||
        item.client !== client ||
        item.seq !== seq ||
        tx.signatures.length !== 1 ||
        !Keypair.fromPublicKey(client).verify(tx.hash(), tx.signatures[0].signature())
      )
        return send(403)
      pending.delete(hash)
      const { o, terms, reason } = item
      const amount = units(o.amount_usdc)
      if (typeof terms === "object") {
        if (orders.has(o.task_id) || amount > account.balance || o.deadline_unix < time + 60) return send(409)
        account.balance -= amount
        orders.set(o.task_id, o)
      } else {
        if (!allowed(o).includes(terms)) return send(409)
        if (terms === "reject") {
          o.status = "Disputed"
          o.reason = reason
          o.closes = o.now + 30 * 86400
        } else if (terms === "refund_expired") settle(o, "Refunded", amount)
        else if (terms === "split_after_arbitration_timeout") settle(o, "Resolved", amount - amount / 2n)
        else settle(o, "Released", 0n)
      }
      account.seq++
      o.history.push(hash)
      const kind =
        typeof terms === "string"
          ? {
              approve: "Approved",
              settle_team: "TeamSettled",
              release_after_review: "ReviewElapsed",
              split_after_arbitration_timeout: "ArbitrationTimeout",
            }[terms]
          : ""
      ledger?.publish(o, kind, hash)
      return send(200, {
        hash,
        contract: "escrow",
        function: typeof terms === "string" ? terms : "create_escrow",
        result: null,
        tx_url: null,
      })
    }
    if (!post || !order) return send(404)
    if (operation === "transactions" && body.source === client && allowed(order).includes(body.action))
      return build(order, body.action, body.reason_hash)
    if (operation === "advance" && ["Funded", "Submitted", "Disputed"].includes(order.status)) {
      order.offset = Math.max(
        order.offset,
        (order.status === "Funded" ? order.deadline_unix : order.closes) + 1 - time,
      )
      return send(200)
    }
    if (operation === "simulate-arbiter" && order.status === "Disputed" && order.now < order.closes) {
      const n = units(body.client_amount_usdc)
      if (n < 0n || n > units(order.amount_usdc)) return send(400)
      settle(order, "Resolved", n)
      ledger?.publish(order, "Arbiter")
      return send(200)
    }
    if (operation === "execute" && order.status === "Funded" && order.now < order.deadline_unix) {
      order.deliveries = order.shares.map(({ handle }) => {
        const output = JSON.stringify(
          { demo: true, task_id: id, handle, brief: order.task, result: "Sample delivery for local review" },
          null,
          2,
        )
        return deliver(id, lookup(handle), output)
      })
      order.status = "Submitted"
      ledger?.publish(order)
      order.closes = order.now + order.review_window_seconds
      res.writeHead(200, { "Content-Type": "text/event-stream" })
      const event = (type, message, data) => "data: " + JSON.stringify({ type, message, data }) + "\n\n"
      for (const d of order.deliveries)
        res.write(event("delivered", d.handle + " delivered", { agent: d.handle, evidence_hash: d.evidence_hash }))
      const count = order.deliveries.length
      return res.end(event("complete", "Every agent delivered", { delivered: count, expected: count }))
    }
    return send(409)
  }
}
