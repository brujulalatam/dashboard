import { Address, Keypair, Networks, TransactionBuilder, scValToNative } from "@stellar/stellar-sdk"
import { hex, type Evidence } from "@/lib/evidence"
import { contract, rpcRequest, readEntries } from "@/lib/evidence-rpc"
import { recent, registry } from "@/lib/public-activity"

export function matchesSubmission(xdr: string, hash: string, d: Evidence, anchor: string, key: string) {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET)
  if (
    d.network !== "testnet" ||
    d.escrow_contract !== contract ||
    d.agent.delivery_key !== key ||
    tx.hash().toString("hex") !== hash ||
    !("source" in tx) ||
    tx.source !== key ||
    tx.operations.length !== 1
  )
    return false
  const op = tx.operations[0]
  if (op.type !== "invokeHostFunction" || (op.source && op.source !== key)) return false
  const invocation = op.func.invokeContract()
  if (
    Address.fromScAddress(invocation.contractAddress()).toString() !== contract ||
    invocation.functionName().toString() !== "submit" ||
    invocation.args().length !== 3
  )
    return false
  const [task, handle, evidence] = invocation.args().map((s) => scValToNative(s))
  if (task !== d.task_id || handle !== d.agent.handle || hex(evidence) !== anchor) return false
  return tx.signatures.some((s) => Keypair.fromPublicKey(key).verify(tx.hash(), s.signature()))
}

export async function checkSubmission(d: Evidence, anchor: string, signal: AbortSignal) {
  const [events, agents] = await Promise.all([
    recent(signal),
    readEntries<{ delivery_key: string }>(registry, "Agent", [d.agent.handle], signal),
  ])
  const event = events.find(
    (e) => e.name === "evidence_submitted" && e.subject === d.task_id && e.body.handle === d.agent.handle,
  )
  const key = agents.get(d.agent.handle)?.delivery_key
  if (!event || !key || key !== d.agent.delivery_key) return null
  const result = await rpcRequest("getTransaction", { hash: event.hash }, signal)
  if (result.status !== "SUCCESS") return null
  return matchesSubmission(result.envelopeXdr, event.hash, d, anchor, key) ? event.hash : null
}
