// Read-only. Use an ephemeral source, never a funded account or a signing key.
import {
  Networks,
  Account,
  Keypair,
  Operation,
  TransactionBuilder,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk"
import { readFileSync } from "node:fs"
const server = new rpc.Server("https://mainnet.sorobanrpc.com")
const wasm = readFileSync(new URL("../contracts/evidence-attestation/evidence_attestation.wasm", import.meta.url))
const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), "0"), {
  networkPassphrase: Networks.PUBLIC,
  fee: "1000",
})
  .addOperation(Operation.uploadContractWasm({ wasm }))
  .setTimeout(180)
  .build()
const sim = await server.simulateTransaction(tx)
if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) throw Error(sim.error || "Simulation failed")
console.log({
  bytes: wasm.length,
  ledger: sim.latestLedger,
  hash: scValToNative(sim.result.retval).toString("hex"),
  maxUploadXLM: Number(rpc.assembleTransaction(tx, sim).build().fee) / 1e7,
})
