// Shared by the loopback fixture and browser. Never use a Stellar network passphrase here.
import {
  Account,
  Address,
  Contract,
  TransactionBuilder,
  nativeToScVal as sc,
  xdr,
} from "@stellar/stellar-sdk"

export const sandboxNetwork = "Brujula isolated escrow simulator v2"
export const sandboxContract = "CBIVCUKRKFIVCUKRKFIVCUKRKFIVCUKRKFIVCUKRKFIVCUKRKFIVCR62"
export type Share = { handle: string; amount_usdc: string }
export type Terms = {
  task: string
  shares: Share[]
  arbiter: string
  deadline_seconds: number
  review_window_seconds: number
}
/** The terms as the API takes them: a share names its agent. */
export const apiTerms = ({ shares, ...terms }: Terms) => ({
  ...terms,
  shares: shares.map(({ handle, amount_usdc }) => ({ agent: handle, amount_usdc })),
})
export type Action =
  | "approve"
  | "settle_team"
  | "refund_expired"
  | "reject"
  | "release_after_review"
  | "split_after_arbitration_timeout"
export type Order = Terms & {
  client: string
  task_id: string
  deadline_unix: number
  amount_usdc: string
  status: "Funded" | "Submitted" | "Released" | "Disputed" | "Refunded" | "Resolved"
  closes: number
  now: number
  deliveries: { handle: string; output: string; json: string; zip: string; evidence_hash: string }[]
  refund?: string
  payouts?: string[]
  reason?: string
  history: string[]
}
export function units(value: string) {
  if (!/^\d{1,12}(\.\d{1,7})?$/.test(value)) return -1n
  const [whole, part = ""] = value.split(".")
  return BigInt(whole + part.padEnd(7, "0"))
}
export function isOpen(status: Order["status"]) {
  return status === "Funded" || status === "Submitted" || status === "Disputed"
}

export function paymentTotals(orders: Order[]) {
  const locked = orders.reduce((n, o) => n + (isOpen(o.status) ? units(o.amount_usdc) : 0n), 0n)
  const paid = orders.some((o) => !isOpen(o.status) && !o.payouts)
    ? undefined
    : orders.flatMap((o) => o.payouts ?? []).reduce((n, p) => n + units(p), 0n)
  return { locked, paid }
}

export function allowed(order: Order): Action[] {
  switch (order.status) {
    case "Funded":
      return order.now > order.deadline_unix ? ["refund_expired"] : []
    case "Submitted":
      return order.now >= order.closes
        ? ["release_after_review"]
        : [order.shares.length === 1 ? "approve" : "settle_team", "reject"]
    case "Disputed":
      return order.now >= order.closes ? ["split_after_arbitration_timeout"] : []
    default:
      return []
  }
}

export function envelope(
  source: string,
  id: string,
  seq: string,
  deadline: number,
  terms: Terms | Action,
  reason?: string,
) {
  const args = [sc(id)]
  if (typeof terms === "object") {
    args.unshift(new Address(source).toScVal())
    args.push(
      xdr.ScVal.scvVec(
        terms.shares.map((s) =>
          sc(
            { amount: units(s.amount_usdc), handle: s.handle },
            { type: { amount: ["symbol", "i128"], handle: ["symbol", "string"] } },
          ),
        ),
      ),
      sc(BigInt(deadline), { type: "u64" }),
      sc(BigInt(terms.review_window_seconds), { type: "u64" }),
      new Address(terms.arbiter).toScVal(),
    )
  } else if (terms === "reject") {
    if (!reason || !/^[a-f0-9]{64}$/.test(reason)) throw Error("Missing reason")
    args.push(sc(Uint8Array.from(reason.match(/../g)!, (b) => parseInt(b, 16))))
  }
  const op = new Contract(sandboxContract).call(typeof terms === "string" ? terms : "create_escrow", ...args)
  return new TransactionBuilder(new Account(source, seq), { fee: "100", networkPassphrase: sandboxNetwork })
    .addOperation(op)
    .setTimeout(0)
    .build()
}
