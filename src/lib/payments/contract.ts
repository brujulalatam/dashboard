/** A payment's contract, read straight from a Stellar RPC and not from our API. */

import { IS_MAINNET } from "@/lib/env"
import { hex } from "@/lib/evidence"
import { MAINNET } from "@/lib/mainnet/config"
import { PaymentError } from "@/lib/payments/api"
import { isKnownCode } from "@/lib/payments/network"

const RPC_URL = IS_MAINNET ? MAINNET.rpcUrl : "https://soroban-testnet.stellar.org"

export type ContractRecord = {
  /** The payment's id. */
  payment: string
  /** SHA-256 of the evidence document, written by the agent. Null before the delivery. */
  evidence: string | null
  /** The only account that can write it. */
  provider: string
}

/** Null when there is no Trustless Work contract at that address. */
export async function readContract(id: string): Promise<ContractRecord | null> {
  const { rpc, scValToNative, xdr } = await import("stellar-sdk-17")
  const key = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Escrow")])
  let entry
  try {
    entry = await new rpc.Server(RPC_URL).getContractData(id, key, rpc.Durability.Persistent)
  } catch (error) {
    // The SDK rejects with `{ code: 404 }` when the ledger holds no such entry.
    if (error && typeof error === "object" && "code" in error && error.code === 404) return null
    throw error
  }
  if (entry.val.type !== "contractData") return null
  const escrow = scValToNative(entry.val.contractData.val) as {
    engagement_id?: unknown
    roles?: { service_provider?: unknown }
    milestones?: { evidence?: unknown }[]
  }
  const evidence = escrow.milestones?.[0]?.evidence
  if (typeof escrow.engagement_id !== "string" || typeof escrow.roles?.service_provider !== "string") return null
  return {
    payment: escrow.engagement_id,
    evidence: typeof evidence === "string" && /^[0-9a-f]{64}$/.test(evidence) ? evidence : null,
    provider: escrow.roles.service_provider,
  }
}

const NODE_LAG_ATTEMPTS = 4
const NODE_LAG_MS = 1_500

/**
 * Refuse a contract that does not run Trustless Work's code, before the client deposits in it. The transaction that
 * created it only says which code it asked for, and the API only says which contract it is.
 */
export async function requireKnownCode(id: string): Promise<void> {
  const { Contract, rpc } = await import("stellar-sdk-17")
  const server = new rpc.Server(RPC_URL)
  for (let attempt = 1; ; attempt++) {
    const { entries } = await server.getLedgerEntries(new Contract(id).getFootprint()).catch((error) => {
      throw new PaymentError("offline", `Stellar RPC: ${error instanceof Error ? error.message : String(error)}`)
    })
    const data = entries[0]?.val
    if (data?.type === "contractData") {
      const { val } = data.contractData
      const executable = val.type === "scvContractInstance" ? val.instance.executable : null
      const code = executable?.type === "contractExecutableWasm" ? hex(executable.wasmHash.value) : "none"
      if (isKnownCode(code)) return
      throw new PaymentError("unexpected_transaction", `The contract ${id} runs unknown code ${code}`)
    }
    // Just created: this node may be a ledger behind.
    if (attempt >= NODE_LAG_ATTEMPTS) throw new PaymentError("offline", `The contract ${id} is not on the ledger yet`)
    await new Promise((resolve) => setTimeout(resolve, NODE_LAG_MS))
  }
}
