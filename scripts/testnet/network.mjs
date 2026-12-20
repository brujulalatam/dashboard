import { createHash } from "node:crypto"
import assert from "node:assert/strict"
import {
  Asset,
  Networks,
  rpc,
  contract,
  Account,
  Keypair,
  TransactionBuilder,
  Operation,
  scValToNative,
} from "@stellar/stellar-sdk"
export const networkPassphrase = Networks.TESTNET
export const escrow = "CD5ZLEYLQPOOXR54HMGADBFY3PZ7PR3OVBVRBPWUVSX4KEBOTTAKDYEO"
export const registry = "CAKRB3FZ7AAPT6QAAP4SE3NV44YL2DVSD3YZGT4A2VBSXR2WJBTEWBZC"
export const token = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA"
export const asset = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5")
export const server = new rpc.Server("https://soroban-testnet.stellar.org")
const specs = new Map()
export function transaction(account, op) {
  return new TransactionBuilder(account, { fee: "1000", networkPassphrase })
    .addOperation(op)
    .setTimeout(120)
    .build()
}
export function call(id, fn, params) {
  return Operation.invokeContractFunction({
    contract: id,
    function: fn,
    args: specs.get(id).funcArgsToScVals(fn, params),
  })
}
export async function read(id, fn, params = {}) {
  const tx = transaction(new Account(Keypair.random().publicKey(), "0"), call(id, fn, params))
  const sim = await server.simulateTransaction(tx)
  if (rpc.Api.isSimulationError(sim)) throw Error(sim.error)
  return scValToNative(sim.result.retval)
}
export async function preflight() {
  const network = await server.getNetwork()
  assert.equal(network.passphrase, Networks.TESTNET)
  assert.equal(asset.contractId(networkPassphrase), token)
  await Promise.all(
    [
      [escrow, "be269a87323c3f3b7a59a219be079894d6e1028c601e3bc3cf3883c00197bfee"],
      [registry, "75ccd0920aee9615e77df950f0f01140fc3662999ee12a215181e6f12a8ae068"],
    ].map(async ([id, expected]) => {
      const wasm = await server.getContractWasmByContractId(id)
      assert.equal(createHash("sha256").update(wasm).digest("hex"), expected)
      specs.set(id, contract.Spec.fromWasm(wasm))
    }),
  )
  const [t, r, count] = await Promise.all([
    read(escrow, "token"),
    read(escrow, "registry"),
    read(registry, "count"),
  ])
  assert.equal(t, token)
  assert.equal(r, registry)
  console.log(
    "Verified Testnet, protocol",
    network.protocolVersion,
    "both WASM hashes, USDC, registry, agents:",
    count,
  )
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export async function submit(tx) {
  const hash = Buffer.from(tx.hash()).toString("hex")
  const sent = await server.sendTransaction(tx)
  if (!["PENDING", "DUPLICATE"].includes(sent.status))
    throw Error("Transaction " + sent.status + " " + hash + " " + sent.errorResult?.result.type)
  for (let i = 0; i < 50; i++) {
    await sleep(1200)
    const result = await server.getTransaction(hash)
    if (result.status === "SUCCESS") return hash
    if (result.status === "FAILED")
      throw Error("Transaction failed " + hash + " " + result.resultXdr.result.type)
  }
  throw Error("Unconfirmed transaction " + hash)
}
