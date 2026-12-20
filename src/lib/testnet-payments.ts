import {
  Account,
  Asset,
  Operation,
  Address,
  Keypair,
  Networks,
  Transaction,
  TransactionBuilder,
  StrKey,
} from "@stellar/stellar-sdk"
import { realAgents, testnetPreview } from "@/lib/local-demo"
import { remoteBuild, remoteExecute, forgetRemote } from "@/lib/remote-agents"
import { contract, readEntries, rpcRequest } from "@/lib/evidence-rpc"
import { displayPrice } from "@/lib/registry"
import { allocations, recent, settlementRefund } from "@/lib/public-activity"
import { hex, sha256 } from "@/lib/evidence"
import { envelope, type Terms, type Action, type Order } from "@/lib/escrow-demo"
const digest = (value: string) => sha256(new TextEncoder().encode(value))

const key = "brujula:freighter:testnet"
const api = "http://127.0.0.1:5059"
const issuer = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
function guard() {
  if (
    !testnetPreview ||
    location.origin !== (realAgents ? "http://127.0.0.1:3012" : "http://127.0.0.1:3011") ||
    contract !== "CD5ZLEYLQPOOXR54HMGADBFY3PZ7PR3OVBVRBPWUVSX4KEBOTTAKDYEO"
  )
    throw Error("Disabled")
}
export function account() {
  guard()
  return sessionStorage.getItem(key)
}
export function changeAccount(source?: string) {
  guard()
  forgetRemote()
  packages.clear()
  if (source) sessionStorage.setItem(key, source)
  else sessionStorage.removeItem(key)
  window.dispatchEvent(new Event("lab:wallet"))
}
export async function wallet(connect = false) {
  guard()
  const f = await import("@stellar/freighter-api")
  if (!(await f.isConnected()).isConnected) {
    forgetRemote()
    throw Error("missing")
  }
  const a = connect ? await f.requestAccess() : await f.getAddress()
  if (a.error || !StrKey.isValidEd25519PublicKey(a.address) || (!connect && a.address !== account())) {
    forgetRemote()
    throw Error("account")
  }
  const n = await f.getNetworkDetails()
  if (n.error || n.networkPassphrase !== Networks.TESTNET) {
    forgetRemote()
    throw Error("network")
  }
  return a.address
}
async function post(path: string, body: object) {
  guard()
  const r = await fetch(api + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(150000),
  })
  if (!r.ok) throw Error("lab")
  return r.json()
}
type RecordData = { task: string; nonce: string; history: string[]; deliveries: Order["deliveries"] }
// Remote packages may exceed browser storage quotas. Recover them via the authenticated ZIP endpoint.
const packages = new Map<string, Order["deliveries"]>()
function store(source: string) {
  const name = key + ":" + source
  const rows: Record<string, RecordData> = JSON.parse(localStorage.getItem(name) ?? "{}")
  function save(id: string, row: RecordData) {
    const latest = JSON.parse(localStorage.getItem(name) ?? "{}")
    latest[id] = row
    localStorage.setItem(name, JSON.stringify(latest))
  }
  return { rows, save }
}
type Chain = {
  client: string
  status: [Order["status"]]
  amount: bigint
  deadline: bigint
  review_window: bigint
  submitted_at: bigint
  funded_at: bigint
  disputed_at: bigint
  arbiter: string
  reject_reason?: Uint8Array
  payees: { handle: string; amount: bigint; evidence?: Uint8Array }[]
}
const price = (v: bigint) => displayPrice(String(v))
export async function liveLedger() {
  if (!account()) throw Error("account")
  const source = await wallet()
  const { rows } = store(source)
  const signal = AbortSignal.timeout(18000)
  const [entries, r] = await Promise.all([
    readEntries<Chain>(contract, "Escrow", Object.keys(rows).reverse(), signal),
    fetch("https://horizon-testnet.stellar.org/accounts/" + source, { signal }),
  ])
  if (!r.ok && r.status !== 404) throw Error("balance")
  const balances: { asset_code: string; asset_issuer: string; balance: string }[] = r.ok
    ? (await r.json()).balances
    : []
  const balance = balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === issuer)?.balance ?? "0"
  const needsEvents = Array.from(entries.values()).some(
    (c) => c.client === source && c.status[0] === "Resolved",
  )
  // Missing RPC history must not hide balances or imply a 50/50 settlement.
  const events = needsEvents ? await recent(signal).catch(() => []) : []
  const escrows: Order[] = []
  for (const [task_id, c] of entries) {
    if (c.client !== source) continue
    const status = c.status[0]
    const row = rows[task_id]
    const close = events.find((e) => e.subject === task_id && e.name === "escrow_resolved")
    const refund = settlementRefund(status, c.amount, close)
    escrows.push({
      task_id,
      client: source,
      task: row.task,
      status,
      history: row.history,
      deadline_unix: Number(c.deadline),
      deadline_seconds: Number(c.deadline - c.funded_at),
      review_window_seconds: Number(c.review_window),
      arbiter: c.arbiter,
      now: Math.floor(Date.now() / 1000),
      amount_usdc: price(c.amount),
      closes: Number(status === "Disputed" ? c.disputed_at + 2592000n : c.submitted_at + c.review_window),
      reason: c.reject_reason ? hex(c.reject_reason) : undefined,
      shares: c.payees.map((p) => ({ handle: p.handle, amount_usdc: price(p.amount) })),
      deliveries: (realAgents ? (packages.get(source + ":" + task_id) ?? []) : row.deliveries).filter((d) =>
        c.payees.some((p) => p.handle === d.handle && p.evidence && hex(p.evidence) === d.evidence_hash),
      ),
      refund: refund === undefined ? undefined : price(refund),
      payouts: refund !== undefined
        ? allocations(
            c.payees.map((p) => p.amount),
            refund,
          ).map(price)
        : undefined,
    })
  }
  if (account() !== source) throw Error("account")
  return { balance, escrows, activated: r.ok }
}
export async function executeLab(id: string) {
  const source = await wallet()
  const { rows, save } = store(source)
  const row = rows[id]
  const deliveries = realAgents
    ? await remoteExecute(id, source, wallet, row.task)
    : await post("/execute", { task_id: id, task: row.task, nonce: row.nonce })
  if (realAgents) {
    if ((await wallet()) !== source) throw Error("account")
    packages.set(source + ":" + id, deliveries)
  } else save(id, { ...row, deliveries })
}
export function validateEnvelope(
  xdr: string,
  source: string,
  id: string,
  deadline: number,
  terms: Terms | Action,
  reason?: string,
) {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET)
  if (
    !(tx instanceof Transaction) ||
    tx.source !== source ||
    tx.operations.length !== 1 ||
    tx.signatures.length ||
    Number(tx.fee) > 20000000 ||
    !tx.timeBounds ||
    Number(tx.timeBounds.maxTime) <= Date.now() / 1000 ||
    Number(tx.timeBounds.maxTime) > Date.now() / 1000 + (realAgents ? 330 : 150)
  )
    throw Error("Envelope")
  const op = tx.operations[0]
  const expected = envelope(source, id, "0", deadline, terms, reason).operations[0]
  if (op.type !== "invokeHostFunction" || op.source || expected.type !== "invokeHostFunction")
    throw Error("Operation")
  const call = op.func.invokeContract()
  const want = expected.func.invokeContract()
  if (
    Address.fromScAddress(call.contractAddress()).toString() !== contract ||
    call.functionName().toString() !== want.functionName().toString() ||
    call.args().length !== want.args().length ||
    call.args().some((v, i) => v.toXDR("base64") !== want.args()[i].toXDR("base64")) ||
    op.auth?.some((a) => a.credentials().switch().value !== 0)
  )
    throw Error("Terms")
  return tx
}
export async function signLive(input: Terms | { action: Action; id: string; reason?: string }) {
  const source = await wallet()
  const { rows, save } = store(source)
  const action = "action" in input
  const nonce = crypto.randomUUID()
  const localId = action ? input.id : "v2-" + (await digest(nonce + input.task)).slice(0, 24)
  const reason = action && input.action === "reject" ? await digest(input.reason!.trim()) : undefined
  const row = action ? rows[input.id] : { nonce, task: input.task, history: [], deliveries: [] }
  if (!row || !/^v2-[a-f0-9]{24}$/.test(localId)) throw Error("Task")
  const built = realAgents
    ? await remoteBuild(source, input, reason, wallet)
    : await post("/build", {
        source,
        task_id: localId,
        ...(action ? { action: input.action, reason } : { terms: { ...input, task: undefined } }),
      })
  const id: string = realAgents ? built.id : localId
  if (!action && rows[id]) throw Error("Duplicate task")
  if (
    !action &&
    (!Number.isSafeInteger(built.deadline) ||
      Math.abs(built.deadline - Date.now() / 1000 - input.deadline_seconds) > 30)
  )
    throw Error("Deadline")
  const tx = validateEnvelope(built.xdr, source, id, built.deadline, action ? input.action : input, reason)
  await signAndSend(tx, source, (hash) => save(id, { ...row, history: [...row.history, hash] }))
  return id
}
export async function prepareBalance() {
  const source = await wallet()
  const url = "https://horizon-testnet.stellar.org/accounts/" + source
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw Error("Balance")
  const { sequence, balances } = await response.json()
  const line = balances.find(
    (b: { asset_code: string; asset_issuer: string }) => b.asset_code === "USDC" && b.asset_issuer === issuer,
  )
  if (line && Number(line.balance) >= 0.2) throw Error("Balance already funded")
  const asset = new Asset("USDC", issuer)
  const builder = new TransactionBuilder(new Account(source, sequence), {
    fee: "1000",
    networkPassphrase: Networks.TESTNET,
  })
  if (!line) builder.addOperation(Operation.changeTrust({ asset }))
  builder.addOperation(
    Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax: "50",
      destination: source,
      destAsset: asset,
      destAmount: "2",
      path: [],
    }),
  )
  await signAndSend(builder.setTimeout(120).build(), source)
}
async function signAndSend(tx: Transaction, source: string, remember?: (hash: string) => void) {
  const f = await import("@stellar/freighter-api")
  if ((await wallet()) !== source) throw Error("account")
  const response = await f.signTransaction(tx.toXDR(), {
    address: source,
    networkPassphrase: Networks.TESTNET,
  })
  if (response.error || !response.signedTxXdr) throw Error("cancel")
  if (response.signerAddress !== source || (await wallet()) !== source) throw Error("account")
  const signed = TransactionBuilder.fromXDR(response.signedTxXdr, Networks.TESTNET)
  const hash = hex(tx.hash())
  if (
    hex(signed.hash()) !== hash ||
    signed.signatures.length !== 1 ||
    !Keypair.fromPublicKey(source).verify(tx.hash(), signed.signatures[0].signature())
  )
    throw Error("Signature")
  remember?.(hash)
  const signal = AbortSignal.timeout(70000)
  const sent = await rpcRequest("sendTransaction", { transaction: response.signedTxXdr }, signal)
  if (sent.hash !== hash || !["PENDING", "DUPLICATE"].includes(sent.status)) throw Error("Send")
  while (!signal.aborted) {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    const result = await rpcRequest("getTransaction", { hash }, signal)
    if (result.status === "SUCCESS") return
    if (result.status === "FAILED") break
  }
  throw Error("Unconfirmed")
}
