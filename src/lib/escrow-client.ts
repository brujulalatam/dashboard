import { localDemo, testnetPreview } from "@/lib/local-demo"
import { liveLedger, executeLab, signLive } from "@/lib/testnet-payments"
import { API_PATH, callInit, readAnswer, type Page } from "@/lib/api-answer"
import { MARKETPLACE_URL } from "@/lib/env"
import { getSessionAddress } from "@/lib/account"
import { completed } from "@/lib/remote-agents"
import { getActiveLocalAddress, signTransactionLocal } from "@/lib/local-wallet"
import { walletAuthFetch } from "@/lib/wallet-auth"
import {
  apiTerms,
  envelope,
  sandboxNetwork,
  sandboxContract,
  units,
  type Order,
  type Terms,
  type Action,
} from "@/lib/escrow-demo"

export type Ledger = { balance: string; escrows: Order[]; activated?: boolean }
export async function digest(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("")
}
async function wallet() {
  if (
    !localDemo ||
    location.origin !== "http://127.0.0.1:3010" ||
    MARKETPLACE_URL !== "http://127.0.0.1:5058"
  )
    throw Error("Local only")
  const client = getActiveLocalAddress()
  if (!client || client !== (await getSessionAddress())) throw Error("Local wallet required")
  return client
}
async function send(path: string, body?: object) {
  await wallet()
  return walletAuthFetch(MARKETPLACE_URL + API_PATH + path, {
    ...callInit({ method: body ? "POST" : "GET", body, signal: AbortSignal.timeout(12000) }),
    redirect: "error",
  })
}
const request = async <T>(path: string, body?: object) => readAnswer<T>(await send(path, body))
export async function ledger(): Promise<Ledger> {
  if (testnetPreview) return liveLedger()
  const data = await request<Page<Order> & { balance: string; escrow_contract: string }>("/escrows")
  if (data.escrow_contract !== sandboxContract) throw Error("Unexpected contract")
  return { balance: data.balance, escrows: data.items }
}
export async function simulate(
  id: string,
  action: "advance" | "execute" | "simulate-arbiter",
  amount?: string,
) {
  if (testnetPreview) {
    if (action !== "execute") throw Error("Disabled")
    return executeLab(id)
  }
  const path = "/escrows/" + id + "/" + action
  if (action !== "execute") return void (await request(path, { client_amount_usdc: amount }))
  if (!(await completed(await send(path, {})))) throw Error("Incomplete delivery")
}
type Built = {
  task_id: string
  source: string
  sequence: string
  contract_id: string
  network_passphrase: string
  amount_usdc: string
  deadline_unix: number
  unsigned_xdr: string
}
export async function confirmTerms(input: Terms | { action: Action; id: string; reason?: string }) {
  if (testnetPreview) return signLive(input)
  const source = await wallet()
  const action = "action" in input
  const reason = action && input.action === "reject" ? await digest(input.reason!.trim()) : undefined
  const built = action
    ? await request<Built>("/escrows/" + input.id + "/transactions", { source, action: input.action, reason_hash: reason })
    : await request<Built>("/escrows", apiTerms(input))
  const id = action ? input.id : built.task_id
  if (
    !/^v2-[a-f0-9]{24}$/.test(id) ||
    built.source !== source ||
    built.network_passphrase !== sandboxNetwork ||
    built.contract_id !== sandboxContract ||
    (!action &&
      (Math.abs(built.deadline_unix - Date.now() / 1000 - input.deadline_seconds) > 10 ||
        units(built.amount_usdc) !== input.shares.reduce((sum, s) => sum + units(s.amount_usdc), 0n)))
  )
    throw Error("Unexpected terms")
  const tx = envelope(source, id, built.sequence, built.deadline_unix, action ? input.action : input, reason)
  if (tx.toXDR() !== built.unsigned_xdr || (await wallet()) !== source) throw Error("Unexpected transaction")
  const signed_xdr = await signTransactionLocal(built.unsigned_xdr, sandboxNetwork)
  const receipt = await request<{ hash: string }>("/transactions", { signed_xdr })
  if (receipt.hash !== tx.hash().toString("hex")) throw Error("Unconfirmed")
  return id
}
