import { Address, StrKey, scValToNative, xdr } from "@stellar/stellar-sdk"
import { hex } from "@/lib/evidence"
import { localDemo } from "@/lib/local-demo"
import { sandboxContract } from "@/lib/escrow-demo"
import { STELLAR_NETWORK } from "@/lib/env"

export const contract = localDemo
  ? sandboxContract
  : import.meta.env.PUBLIC_ESCROW_V2_CONTRACT?.trim() ||
    "CD5ZLEYLQPOOXR54HMGADBFY3PZ7PR3OVBVRBPWUVSX4KEBOTTAKDYEO"
export const configured = StrKey.isValidContract(contract) && STELLAR_NETWORK === "TESTNET"
const url = localDemo ? "http://127.0.0.1:5058/rpc" : "https://soroban-testnet.stellar.org"

export async function rpcRequest(method: string, params: object, signal: AbortSignal) {
  if (!configured) throw Error("Invalid network")
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal,
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
  })
  if (!response.ok) throw Error("RPC error")
  const { result, id } = await response.json()

  if (id !== 1 || !result) throw Error("Invalid ledger response")
  return result
}

export async function readEntries<T>(
  address: string,
  kind: "Escrow" | "Rep" | "Agent",
  ids: string[],
  signal: AbortSignal,
) {
  const result = new Map<string, T>()
  const contractAddress = new Address(address).toScAddress()
  const durability = xdr.ContractDataDurability.persistent()
  for (let offset = 0; offset < ids.length; offset += 100) {
    const requests = new Map<string, string>()
    for (const id of ids.slice(offset, offset + 100)) {
      const key = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(kind), xdr.ScVal.scvString(id)])
      const encoded = xdr.LedgerKey.contractData(
        new xdr.LedgerKeyContractData({ contract: contractAddress, key, durability }),
      ).toXDR("base64")
      requests.set(encoded, id)
    }
    const { entries } = await rpcRequest("getLedgerEntries", { keys: [...requests.keys()] }, signal)
    if (!Array.isArray(entries)) throw Error("Invalid ledger entries")
    for (const entry of entries) {
      const row = xdr.LedgerEntryData.fromXDR(entry.xdr, "base64").contractData()
      const key = xdr.LedgerKey.contractData(
        new xdr.LedgerKeyContractData({
          contract: row.contract(),
          key: row.key(),
          durability: row.durability(),
        }),
      ).toXDR("base64")
      const id = requests.get(key)
      if (!id || entry.key !== key || result.has(id)) throw Error("Unexpected ledger entry")
      result.set(id, scValToNative(row.val()) as T)
    }
  }
  return result
}
export async function readEvidence(task: string, signal: AbortSignal) {
  if (!task || task.length > 64) throw Error("Invalid task")
  const row = (
    await readEntries<{ payees: { handle: string; evidence?: Uint8Array }[] }>(
      contract,
      "Escrow",
      [task],
      signal,
    )
  ).get(task)
  if (!row) return []
  const payees = row.payees
  return payees.map((p) => {
    if (
      typeof p.handle !== "string" ||
      (p.evidence != null && (!(p.evidence instanceof Uint8Array) || p.evidence.length !== 32))
    )
      throw Error("Invalid evidence")
    return { handle: p.handle, hash: p.evidence ? hex(p.evidence) : null }
  })
}
