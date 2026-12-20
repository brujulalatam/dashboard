// @vitest-environment node
import { it, expect } from "vitest"
import { Account, Keypair, Networks, TransactionBuilder, Contract, nativeToScVal } from "@stellar/stellar-sdk"
import { contract } from "@/lib/evidence-rpc"
import { matchesSubmission } from "@/lib/submit-signature"
import { parseEvidence } from "@/lib/evidence"
import { readFileSync } from "node:fs"

const sample = JSON.parse(
  readFileSync(new URL("../../scripts/sample-evidence.json", import.meta.url), "utf8"),
)
const doc = parseEvidence(sample.json)
const wallet = Keypair.random()
const key = wallet.publicKey()
doc.agent.delivery_key = key
doc.escrow_contract = contract
const bytes = Buffer.alloc(32, 19)
const hash = bytes.toString("hex")
const tx = new TransactionBuilder(new Account(key, "0"), { fee: "100", networkPassphrase: Networks.TESTNET })
  .addOperation(
    new Contract(contract).call(
      "submit",
      nativeToScVal(doc.task_id),
      nativeToScVal(doc.agent.handle),
      nativeToScVal(bytes),
    ),
  )
  .setTimeout(60)
  .build()
const unsigned = tx.toXDR()
tx.sign(wallet)
const id = tx.hash().toString("hex")
it("binds the submitted commitment to its contract, task, agent and registered signing key", () => {
  expect(matchesSubmission(tx.toXDR(), id, doc, hash, key)).toBe(true)
  expect(matchesSubmission(tx.toXDR(), id, { ...doc, task_id: "other" }, hash, key)).toBe(false)
  expect(matchesSubmission(tx.toXDR(), id, doc, "0".repeat(64), key)).toBe(false)
  expect(matchesSubmission(tx.toXDR(), id, doc, hash, Keypair.random().publicKey())).toBe(false)
})
it("rejects unsigned submissions and other transaction hashes", () => {
  expect(matchesSubmission(unsigned, id, doc, hash, key)).toBe(false)
  expect(matchesSubmission(tx.toXDR(), "1".repeat(64), doc, hash, key)).toBe(false)
})
