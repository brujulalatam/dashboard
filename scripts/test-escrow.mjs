import { test } from "node:test"
import assert from "node:assert/strict"
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk"
const { simulator } = await import(new URL("local-escrow.mjs", import.meta.url))
const client = Keypair.random()
const terms = {
  task: "Review",
  arbiter: Keypair.random().publicKey(),
  deadline_seconds: 3600,
  review_window_seconds: 86400,
  shares: [{ agent: "one", amount_usdc: "1.0000001" }],
}
function start() {
  const handle = simulator(
    ["one", "two"].map((name) => ({
      handle: name,
      arbiters: [terms.arbiter],
      delivery_key: terms.arbiter,
      max_price_usdc: "2",
      active: true,
      reputation: { completed: 0, refunded: 0, disputed: 0 },
    })),
  )
  return (path = "", body, expected = 200, key = client) =>
    handle(
      key.publicKey(),
      body ? "POST" : "GET",
      "/api/v2/" + (path || "escrows"),
      body,
      (status, data) => {
        assert.equal(status, expected)
        return data
      },
      { writeHead() {}, write() {}, end() {} },
    )
}
function signed(call, key = client) {
  const tx = TransactionBuilder.fromXDR(call.unsigned_xdr, call.network_passphrase)
  tx.sign(key)
  return { signed_xdr: tx.toXDR() }
}
const create = "escrows"
const submit = "transactions"
test("isolates wallets and rejects incorrect signatures and replay", () => {
  const api = start()
  const tx = api(create, terms)
  const other = Keypair.random()
  api(submit, signed(tx, other), 403)
  assert.equal(api().total, 0)
  api(submit, signed(tx))
  api(submit, signed(tx), 403)
  assert.equal(api().balance, "98.9999999")
  assert.equal(api("", undefined, 200, other).total, 0)
})
test("enforces prices, shared arbiter and time bounds", () => {
  const api = start()
  for (const amount_usdc of ["0", "0.00000001", "-1", "2.0000001", "1e2"])
    api(create, { ...terms, shares: [{ agent: "one", amount_usdc }] }, 400)
  api(create, { ...terms, shares: terms.shares.concat(terms.shares) }, 400)
  api(create, { ...terms, arbiter: client.publicKey() }, 400)
  api(create, { ...terms, deadline_seconds: 10 }, 400)
  api(create, { ...terms, review_window_seconds: 2592001 }, 400)
})
test("refunds only expired undelivered work and only once", () => {
  const api = start()
  const tx = api(create, terms)
  const path = "escrows/" + tx.task_id + "/"
  api(submit, signed(tx))
  const body = { action: "refund_expired", source: client.publicKey() }
  api(path + "transactions", body, 409)
  api(path + "advance", {})
  api(path + "execute", {}, 409)
  api(submit, signed(api(path + "transactions", body)))
  api(path + "transactions", body, 409)
  assert.equal(api().balance, "100.0000000")
})
test("dispute timeout preserves every stroop across a team", () => {
  const api = start()
  const tx = api(create, { ...terms, shares: [...terms.shares, { agent: "two", amount_usdc: "1" }] })
  api(submit, signed(tx))
  const path = "escrows/" + tx.task_id + "/"
  const action = (action, status = 200) =>
    api(path + "transactions", { action, source: client.publicKey(), reason_hash: "a".repeat(64) }, status)
  api(path + "execute", {})
  action("approve", 409)
  api(submit, signed(action("reject")))
  action("split_after_arbitration_timeout", 409)
  api(path + "advance", {})
  api(submit, signed(action("split_after_arbitration_timeout")))
  assert.equal(api().balance, "99.0000000")
  assert.deepEqual(api().items[0].payouts, ["0.5000001", "0.4999999"])
})
