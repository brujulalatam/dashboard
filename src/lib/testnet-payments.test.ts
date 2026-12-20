import { expect, it } from "vitest"
import { Account, Contract, Keypair, TransactionBuilder, Networks } from "@stellar/stellar-sdk"
import { contract } from "@/lib/evidence-rpc"
import { envelope, sandboxContract } from "@/lib/escrow-demo"
import { validateEnvelope } from "@/lib/testnet-payments"

const source = Keypair.random().publicKey()
const id = "v2-0123456789abcdef01234567"
const deadline = Math.floor(Date.now() / 1000) + 3600
const terms = {
  task: "test",
  shares: [{ handle: "lab-a", amount_usdc: "0.1" }],
  arbiter: Keypair.random().publicKey(),
  deadline_seconds: 3600,
  review_window_seconds: 86400,
}
function build(address = contract, fee = "1000", count = 1) {
  const expected = envelope(source, id, "1", deadline, terms).operations[0]
  if (expected.type !== "invokeHostFunction") throw Error()
  const builder = new TransactionBuilder(new Account(source, "1"), {
    fee,
    networkPassphrase: Networks.TESTNET,
  })
  for (let n = 0; n < count; n++)
    builder.addOperation(
      new Contract(address).call("create_escrow", ...expected.func.invokeContract().args()),
    )
  return builder.setTimeout(120).build().toXDR()
}
it("accepts the reviewed Testnet invocation", () => {
  expect(validateEnvelope(build(), source, id, deadline, terms).source).toBe(source)
})
it("rejects different sources, tasks, recipients, amounts, deadlines and review windows", () => {
  const tx = build()
  expect(() => validateEnvelope(tx, terms.arbiter, id, deadline, terms)).toThrow()
  expect(() => validateEnvelope(tx, source, id + "a", deadline, terms)).toThrow()
  expect(() => validateEnvelope(tx, source, id, deadline + 1, terms)).toThrow()
  for (const change of [
    { review_window_seconds: 60 },
    { arbiter: source },
    { shares: [{ handle: "lab-b", amount_usdc: "0.1" }] },
    { shares: [{ handle: "lab-a", amount_usdc: "0.2" }] },
  ]) {
    expect(() => validateEnvelope(tx, source, id, deadline, { ...terms, ...change })).toThrow()
  }
})
it("rejects the simulator, excessive fees, extra operations and action substitution", () => {
  for (const tx of [build(sandboxContract), build(contract, "20000001"), build(contract, "1000", 2)])
    expect(() => validateEnvelope(tx, source, id, deadline, terms)).toThrow()
  expect(() => validateEnvelope(build(), source, id, deadline, "approve")).toThrow()
})
