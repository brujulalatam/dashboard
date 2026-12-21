import {
  Account,
  Address,
  Contract,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  type Transaction,
} from "@stellar/stellar-sdk"
import { hex, sha256 } from "@/lib/evidence"

export const configuredContract = import.meta.env.PUBLIC_ATTESTATION_CONTRACT?.trim() || ""
export const signingEnabled =
  import.meta.env.PUBLIC_STELLAR_NETWORK?.trim().toUpperCase() === "PUBLIC" &&
  import.meta.env.PUBLIC_ATTESTATION_SIGNING === "1"
export const wasmHash =
  import.meta.env.PUBLIC_ATTESTATION_WASM_SHA256?.trim().toLowerCase() ||
  "79485d27efe65c74fe06a7752997c0dd99c4ec184d4bb3ac33b7002aa2a44915"
export const explorer = "https://stellar.expert/explorer/public/"
const endpoint = "https://mainnet.sorobanrpc.com"
const server = new rpc.Server(endpoint)
export const steps = [
  "attester",
  "attest",
  "get_attestation",
  "has_passing_attestation",
  "matches_evidence",
] as const
export type Step = (typeof steps)[number]
export type Wallet = "Cosmos Pay" | "Freighter"
export type Proof = {
  source: string
  contract: string
  task: string
  agent: string
  hash: string
  passed: boolean
}
export type Receipt = {
  step: Step
  hash: string
  fee: number
  contract: string
  task: string
  failed?: boolean
}
export const cap = 3_000_000
export const xlm = (n: number) => (n / 1e7).toFixed(7)
export const withinLimit = (spent: number, fee: number) =>
  Number.isSafeInteger(spent) && spent >= 0 && Number.isSafeInteger(fee) && fee > 0 && spent + fee <= cap

type Provider = {
  getAddress(): Promise<{ address: string; error?: unknown }>
  getNetworkDetails(): Promise<{ networkPassphrase: string; error?: unknown }>
  signTransaction(
    xdr: string,
    options: { address: string; networkPassphrase: string },
  ): Promise<{ signedTxXdr: string; signerAddress?: string; error?: unknown }>
}
async function provider(wallet: Wallet): Promise<Provider> {
  if (wallet === "Freighter") return import("@stellar/freighter-api")
  const cosmos = (window as Window & { cosmosWallet?: Provider }).cosmosWallet
  if (!cosmos) throw Error("wallet")
  return cosmos
}
export async function walletAddress(wallet: Wallet, connect = false) {
  const api = await provider(wallet)
  const account =
    wallet === "Freighter" && connect
      ? await (await import("@stellar/freighter-api")).requestAccess()
      : await api.getAddress()
  if (account.error || !StrKey.isValidEd25519PublicKey(account.address)) throw Error("wallet")
  const net = await api.getNetworkDetails()
  if (net.error || net.networkPassphrase !== Networks.PUBLIC) throw Error("network")
  return account.address
}

export function digestBytes(value: string) {
  if (!/^[0-9a-f]{64}$/.test(value)) throw Error("hash")
  return Uint8Array.from(value.match(/../g)!, (pair) => parseInt(pair, 16))
}

export function evidenceOperation(step: Step, p: Proof) {
  if (!StrKey.isValidContract(p.contract) || (configuredContract && p.contract !== configuredContract))
    throw Error("badContract")
  if (step !== "attester" && (!p.task.trim() || p.task.length > 80)) throw Error("badTask")
  if (step === "attest" && !StrKey.isValidEd25519PublicKey(p.agent)) throw Error("badAgent")
  const contract = new Contract(p.contract)
  const task = nativeToScVal(p.task, { type: "string" })
  const digest = () => nativeToScVal(digestBytes(p.hash))
  switch (step) {
    case "attester":
      return contract.call("attester")
    case "attest":
      return contract.call("attest", task, new Address(p.agent).toScVal(), digest(), nativeToScVal(p.passed))
    case "get_attestation":
      return contract.call("get_attestation", task)
    case "has_passing_attestation":
      return contract.call("has_passing_attestation", task)
    case "matches_evidence":
      return contract.call("matches_evidence", task, digest())
  }
}

export async function prepare(step: Step, p: Proof) {
  const op = evidenceOperation(step, p)
  if ((await server.getNetwork()).passphrase !== Networks.PUBLIC) throw Error("network")
  const code = await server.getContractWasmByContractId(p.contract)
  if ((await sha256(new Uint8Array(code))) !== wasmHash) throw Error("wasm")
  const account = p.source
    ? await server.getAccount(p.source)
    : new Account(Keypair.random().publicKey(), "0")
  const raw = new TransactionBuilder(account, { fee: "1000", networkPassphrase: Networks.PUBLIC })
    .addOperation(op)
    .setTimeout(180)
    .build()
  const sim = await server.simulateTransaction(raw)
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result || rpc.Api.isSimulationRestore(sim))
    throw Error("simulation")
  const tx = rpc.assembleTransaction(raw, sim).build()
  const value = scValToNative(sim.result.retval)
  const { contract, task } = p
  const result =
    step === "get_attestation" && value
      ? JSON.stringify({
          ...value,
          evidence_hash: hex(value.evidence_hash),
          attested_at: String(value.attested_at),
        })
      : String(value ?? "—")
  return { tx, source: p.source, task, step, fee: Number(tx.fee), hash: hex(tx.hash()), contract, result }
}
export type Prepared = Awaited<ReturnType<typeof prepare>>

export async function confirm(receipt: Receipt) {
  for (let i = 0; i < 35; i++) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getTransaction",
        params: { hash: receipt.hash },
      }),
    })
    const { result } = await res.json()
    if (result?.status === "FAILED") throw Error("failed")
    if (result?.status === "SUCCESS") {
      const confirmed = TransactionBuilder.fromXDR(result.envelopeXdr, Networks.PUBLIC)
      if (hex(confirmed.hash()) !== receipt.hash) throw Error("signature")
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 1800))
  }
  throw Error("pending")
}

export async function submit(
  prepared: Prepared,
  wallet: Wallet,
  spent: number,
  remember: (r: Receipt) => void,
) {
  const { source, step, tx, fee, hash, contract, task } = prepared
  if (!signingEnabled) throw Error("disabled")
  if (
    !source ||
    !withinLimit(spent, fee) ||
    Number(tx.fee) !== fee ||
    tx.source !== source ||
    tx.operations.length !== 1 ||
    tx.operations[0].type !== "invokeHostFunction" ||
    tx.networkPassphrase !== Networks.PUBLIC
  )
    throw Error("limit")
  if ((await walletAddress(wallet)) !== source) throw Error("wallet")
  const api = await provider(wallet)
  const signed = await api.signTransaction(tx.toXDR(), {
    address: source,
    networkPassphrase: Networks.PUBLIC,
  })
  if (signed.error || !signed.signedTxXdr) throw Error("signature")
  const envelope = TransactionBuilder.fromXDR(signed.signedTxXdr, Networks.PUBLIC)
  if (
    !("source" in envelope) ||
    (signed.signerAddress && signed.signerAddress !== source) ||
    hex(envelope.hash()) !== hash ||
    envelope.signatures.length !== 1 ||
    !Keypair.fromPublicKey(source).verify(tx.hash(), envelope.signatures[0].signature())
  )
    throw Error("signature")
  const receipt = { step, fee, hash, contract, task }
  remember(receipt)
  const sent = await server.sendTransaction(envelope as Transaction)
  if (sent.hash !== hash || !["PENDING", "DUPLICATE"].includes(sent.status)) throw Error("pending")
  return receipt
}
