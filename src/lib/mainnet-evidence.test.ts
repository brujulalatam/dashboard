// @vitest-environment node
import { readFileSync } from "node:fs"
import {
  Account,
  Address,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  scValToNative,
} from "@stellar/stellar-sdk"
import { sha256 } from "@/lib/evidence"
import {
  cap,
  evidenceOperation,
  signingEnabled,
  steps,
  submit,
  wasmHash,
  withinLimit,
  type Prepared,
} from "@/lib/mainnet-evidence"

const source = Keypair.random().publicKey()
const proof = {
  source,
  contract: StrKey.encodeContract(Buffer.alloc(32, 1)),
  agent: source,
  task: "brujula-knowledge-search-01",
  passed: true,
  hash: "9dcff04f07eab014d1ff0e4a161d95d474ac5bc98383288c81291e5a888c482f",
}
const wasm = readFileSync("contracts/evidence-attestation/evidence_attestation.wasm")

it("matches the packaged contract exports and sample delivery", async () => {
  expect(await sha256(new Uint8Array(wasm))).toBe(wasmHash)
  const exported = WebAssembly.Module.exports(new WebAssembly.Module(new Uint8Array(wasm)))
    .filter((e) => e.kind === "function" && !e.name.startsWith("_"))
    .map((e) => e.name)
  expect(exported.sort()).toEqual([...steps].sort())
  expect(await sha256(new Uint8Array(readFileSync("public/contracts/brujula-delivery.md")))).toBe(proof.hash)
})

it.each(steps)("builds one unsigned public network operation for %s", (step) => {
  const tx = new TransactionBuilder(new Account(source, "0"), {
    networkPassphrase: Networks.PUBLIC,
    fee: "1000",
  })
    .addOperation(evidenceOperation(step, proof))
    .setTimeout(180)
    .build()
  expect(tx.signatures).toHaveLength(0)
  expect(tx.operations).toHaveLength(1)
  const op = tx.operations[0]
  if (op.type !== "invokeHostFunction") throw Error("not a Soroban invocation")
  const fn = op.func.invokeContract()
  expect(Address.fromScAddress(fn.contractAddress()).toString()).toBe(proof.contract)
  expect(fn.functionName().toString()).toBe(step)
  const digest = new Uint8Array(Buffer.from(proof.hash, "hex"))
  const args = {
    attester: [],
    attest: [proof.task, source, digest, true],
    get_attestation: [proof.task],
    has_passing_attestation: [proof.task],
    matches_evidence: [proof.task, digest],
  }
  expect(fn.args().map((v) => scValToNative(v))).toEqual(args[step])
})
it("rejects invalid inputs before any wallet request", () => {
  expect(() => evidenceOperation("attest", { ...proof, hash: "00" })).toThrow("hash")
  expect(() => evidenceOperation("attest", { ...proof, agent: "" })).toThrow("badAgent")
  expect(() => evidenceOperation("attester", { ...proof, contract: "C" })).toThrow("badContract")
  expect(() => evidenceOperation("get_attestation", { ...proof, task: " " })).toThrow("badTask")
})
it("blocks submission by default and checks the combined fee ceiling", async () => {
  expect(signingEnabled).toBe(false)
  await expect(submit({} as Prepared, "Cosmos Pay", 0, vi.fn())).rejects.toThrow("disabled")
  expect(withinLimit(cap - 10, 10)).toBe(true)
  expect(withinLimit(cap - 10, 11)).toBe(false)
})
