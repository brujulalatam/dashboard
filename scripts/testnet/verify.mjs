import { readFileSync, writeFileSync } from "node:fs"
import assert from "node:assert/strict"
import { createRequire } from "node:module"
const { asset, escrow, registry, read, preflight, server } = await import(
  new URL("network.mjs", import.meta.url)
)
const { envelope } = await import(new URL("../../src/lib/escrow-demo.ts", import.meta.url))
const { TransactionBuilder, Networks, Keypair, Address, scValToNative } = createRequire(
  new URL("../../package.json", import.meta.url),
)("@stellar/stellar-sdk")
const path = new URL("../../testnet-report/report.json", import.meta.url)
const report = JSON.parse(readFileSync(path, "utf8"))
await preflight()
assert.equal(report.escrow, escrow)
assert.equal(report.registry, registry)
const profiles = await Promise.all(report.agents.map((handle) => read(registry, "agent", { handle })))
const checks = {}
for (const p of profiles) {
  assert(!p.active)
  const txHash = report.steps[(p.handle === report.agents[0] ? "approval" : "team") + "-submit-" + p.handle]
  const result = await server.getTransaction(txHash)
  const tx = TransactionBuilder.fromXDR(result.envelopeXdr.toXdr("base64"), Networks.TESTNET)
  assert.equal(tx.hash().toString("hex"), txHash)
  assert.equal(tx.source, p.delivery_key)
  assert(tx.signatures.some((s) => Keypair.fromPublicKey(p.delivery_key).verify(tx.hash(), s.signature())))
  console.log("Dashboard SDK: submission signed by registered delivery key", p.handle)
}
// Compare the dashboard builder's argument XDR against successful invocations.
const verifiedCalls = []
for (const [scenario, task] of Object.entries(report.tasks)) {
  for (const [label, hash] of Object.entries(report.steps)) {
    if (!label.startsWith(scenario + "-")) continue
    const fn = label.slice(scenario.length + 1)
    if (fn.startsWith("submit-") || fn === "arbitrate" || fn === "settle_mutual") continue
    const receipt = await server.getTransaction(hash)
    assert.equal(receipt.status, "SUCCESS")
    const tx = TransactionBuilder.fromXDR(receipt.envelopeXdr.toXdr("base64"), Networks.TESTNET)
    assert.equal(tx.hash().toString("hex"), hash)
    const signer = Keypair.fromPublicKey(tx.source)
    assert(tx.signatures.some((s) => signer.verify(tx.hash(), s.signature())))
    const invocation = tx.operations[0].func.invokeContract()
    assert.equal(Address.fromScAddress(invocation.contractAddress()).toString(), escrow)
    assert.equal(invocation.functionName().toString(), fn)
    const args = invocation.args()
    const terms =
      fn === "create_escrow"
        ? {
            shares: report.agents
              .slice(0, scenario === "team" ? 2 : 1)
              .map((handle) => ({ handle, amount_usdc: "0.1" })),
            review_window_seconds: scenario === "review" ? 60 : 3600,
            arbiter: profiles[0].arbiters[0],
          }
        : fn
    const deadline = fn === "create_escrow" ? Number(scValToNative(args[3])) : 0
    const reason = fn === "reject" ? Buffer.from(scValToNative(args[1])).toString("hex") : undefined
    const candidate = envelope(
      tx.source,
      task,
      "0",
      deadline,
      terms,
      reason,
    ).operations[0].func.invokeContract()
    assert.deepEqual(
      candidate.args().map((a) => a.toXDR("base64")),
      args.map((a) => a.toXDR("base64")),
      label,
    )
    verifiedCalls.push(label)
  }
}
console.log("Matching dashboard invocation arguments", verifiedCalls.length)
report.dashboard_calls = verifiedCalls
const accounts = [report.client, ...profiles.map((p) => p.payout)]
for (const [i, address] of accounts.entries()) {
  const response = await fetch("https://horizon-testnet.stellar.org/accounts/" + address)
  assert(response.ok)
  const balance = (await response.json()).balances.find(
    (b) => b.asset_code === "USDC" && b.asset_issuer === asset.getIssuer(),
  )
  console.log(address, balance?.balance)
  assert.equal(balance.balance, ["1.4900000", "0.4100000", "0.1000000"][i])
  checks[address] = balance.balance
}
report.balances_usdc = checks
writeFileSync(path, JSON.stringify(report, null, 2) + "\n")
