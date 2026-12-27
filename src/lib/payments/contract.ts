/** A payment's contract, read straight from a Stellar RPC. What the verifier trusts. */

import { IS_MAINNET } from "@/lib/env"
import { MAINNET } from "@/lib/mainnet/config"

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

