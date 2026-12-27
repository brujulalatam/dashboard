import { agentAccess, invalidateAccess } from "@/lib/agent-session"
export { forgetRemote } from "@/lib/agent-session"
import { Networks } from "@stellar/stellar-sdk"
import { API_PATH, callInit, readAnswer } from "@/lib/api-answer"
import { readEvents, type ApiEvent } from "@/lib/api-events"
import { MARKETPLACE_URL } from "@/lib/env"
import { realAgents } from "@/lib/local-demo"
import { signInMessage } from "@/lib/sep53"
import { contract, readEntries } from "@/lib/evidence-rpc"
import { registry } from "@/lib/public-activity"
import { canonical, hex, inspectEvidence, parseEvidence } from "@/lib/evidence"
import { apiTerms, units, type Terms, type Action } from "@/lib/escrow-demo"
import type { RegistryAgent } from "@/lib/registry"

export function verifyDeployment(config: Record<string, unknown>) {
  const hashes = config.wasm_hashes as Record<string, string> | undefined
  if (
    config.network !== "testnet" ||
    config.network_passphrase !== Networks.TESTNET ||
    config.escrow_contract !== contract ||
    config.registry_contract !== registry ||
    config.usdc_contract !== "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA" ||
    hashes?.registry !== "75ccd0920aee9615e77df950f0f01140fc3662999ee12a215181e6f12a8ae068" ||
    hashes.escrow !== "be269a87323c3f3b7a59a219be079894d6e1028c601e3bc3cf3883c00197bfee"
  )
    throw Error("deployment")
}
export async function verifyAgents(rows: RegistryAgent[], signal: AbortSignal) {
  const map = await readEntries<Omit<RegistryAgent, "max_price_usdc"> & { max_price: bigint }>(
    registry,
    "Agent",
    rows.map((a) => a.handle),
    signal,
  )
  return rows.filter((a) => {
    const live = map.get(a.handle)
    return (
      live &&
      live.handle === a.handle &&
      live.active === a.active &&
      live.owner === a.owner &&
      live.payout === a.payout &&
      live.delivery_key === a.delivery_key &&
      live.max_price === units(a.max_price_usdc) &&
      JSON.stringify(live.arbiters) === JSON.stringify(a.arbiters)
    )
  })
}
async function request(path: string, body?: object, token?: string) {
  if (
    !realAgents ||
    location.origin !== "http://127.0.0.1:3012" ||
    MARKETPLACE_URL !== location.origin + "/api/agents-bridge"
  )
    throw Error("deployment")
  const result = await fetch(MARKETPLACE_URL + API_PATH + path, {
    ...callInit({
      method: body ? "POST" : "GET",
      body,
      headers: token ? { Authorization: "Bearer " + token } : {},
      signal: AbortSignal.timeout(path.endsWith("/execute") ? 365000 : 32000),
    }),
    redirect: "error",
    credentials: "omit",
  })
  if (!result.ok) {
    if (token && (result.status === 401 || result.status === 403)) invalidateAccess(token)
    throw Error(path.startsWith("/sessions") || result.status === 401 ? "auth" : "remote")
  }
  return result
}
const ask = async <T>(path: string, body?: object, token?: string) => readAnswer<T>(await request(path, body, token))
async function login(source: string, current: () => Promise<string>) {
  return agentAccess(source, current, async () => {
    const audience = location.origin
    const challenge = await ask<Record<string, unknown>>("/sessions/challenges", { wallet: source, audience })
    const message = signInMessage(challenge, source, audience, "testnet")
    const { signMessage } = await import("@stellar/freighter-api")
    if ((await current()) !== source) throw Error("account")
    const signed = await signMessage(message, { address: source, networkPassphrase: Networks.TESTNET })
    if (signed.error || !signed.signedMessage) throw Error("cancel")
    if (signed.signerAddress !== source || (await current()) !== source) throw Error("account")
    const signature =
      typeof signed.signedMessage === "string"
        ? signed.signedMessage
        : signed.signedMessage.toString("base64")
    return ask<{ token: string; expires_in: number }>("/sessions", { wallet: source, message, signature })
  })
}
/** A transaction to sign. The ones that create an escrow also say what they will lock. */
type Built = {
  unsigned_xdr: string
  contract_id: string
  function: string
  source: string
  network_passphrase: string
  other_signers: string[]
  task_id?: string
  amount_usdc?: string
  deadline_unix?: number
  review_window_seconds?: number
}
export async function remoteBuild(
  source: string,
  input: Terms | { action: Action; id: string },
  reason: string | undefined,
  current: () => Promise<string>,
) {
  verifyDeployment(await ask("/escrows/config"))
  const action = "action" in input
  const b = action
    ? await ask<Built>("/escrows/" + input.id + "/transactions", { source, action: input.action, reason_hash: reason })
    : await ask<Built>("/escrows", apiTerms(input), await login(source, current))
  const id = action ? input.id : b.task_id
  if (
    !id ||
    !/^v2-[0-9a-f]{24}$/.test(id) ||
    b.source !== source ||
    b.network_passphrase !== Networks.TESTNET ||
    b.contract_id !== contract ||
    !Array.isArray(b.other_signers) ||
    b.other_signers.length ||
    b.function !== (action ? input.action : "create_escrow") ||
    (!action &&
      (b.review_window_seconds !== input.review_window_seconds ||
        units(b.amount_usdc ?? "") !== input.shares.reduce((sum, x) => sum + units(x.amount_usdc), 0n)))
  )
    throw Error("deployment")
  return { id, xdr: b.unsigned_xdr, deadline: b.deadline_unix ?? 0 }
}
/** Whether every agent delivered, once the stream of the work ends. */
export async function completed(stream: Response) {
  let last: ApiEvent<{ delivered?: number; expected?: number } | null> | undefined
  for await (const event of readEvents<NonNullable<typeof last>>(stream)) {
    if (event.type === "error") return false
    last = event
  }
  const { delivered, expected = 0 } = last?.data ?? {}
  return last?.type === "complete" && Number.isInteger(expected) && expected > 0 && delivered === expected
}
export async function remoteExecute(
  id: string,
  source: string,
  current: () => Promise<string>,
  task: string,
) {
  const token = await login(source, current)
  const path = "/escrows/" + id
  const load = async () => {
    const row = (
      await readEntries<{
        client: string
        status: [string]
        payees: { handle: string; evidence?: Uint8Array }[]
      }>(contract, "Escrow", [id], AbortSignal.timeout(15000))
    ).get(id)
    if (!row || row.client !== source) throw Error("account")
    return row
  }
  let row = await load()
  if (row.status[0] === "Funded") {
    const stream = await request(path + "/execute", {}, token)
    if (!(await completed(stream))) throw Error("remote")
    row = await load()
  }
  if (!["Submitted", "Released", "Disputed", "Resolved"].includes(row.status[0])) throw Error("remote")
  return Promise.all(
    row.payees.map(async (p) => {
      if (!p.evidence) throw Error("proof")
      const anchor = hex(p.evidence)
      const url = path + "/evidence/" + encodeURIComponent(p.handle)
      const { document } = await ask<{ document: Record<string, unknown> }>(url)
      const json = canonical(document)
      const d = parseEvidence(json)
      if (
        d.task_id !== id ||
        d.agent.handle !== p.handle ||
        d.escrow_contract !== contract ||
        d.network !== "testnet" ||
        d.deliverable.size > 50000000
      )
        throw Error("proof")
      const bytes = new Uint8Array(await (await request(url + "/package", undefined, token)).arrayBuffer())
      if (!(await inspectEvidence(d, anchor, bytes)).matches) throw Error("proof")
      const output = extractOutput(bytes, d.deliverable.files, task)
      let raw = ""
      for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
      return { json, zip: btoa(raw), handle: p.handle, output, evidence_hash: anchor }
    }),
  )
}
// Only after inspectEvidence has verified the stored ZIP records, paths, sizes and hashes.
export function extractOutput(bytes: Uint8Array, files: { path: string; size: number }[], task: string) {
  let offset = 0
  const contents = new Map<string, string>()
  for (const f of files) {
    offset += 30 + f.path.length
    contents.set(
      f.path,
      new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(offset, offset + f.size)),
    )
    offset += f.size
  }
  const result = contents.get("output.md")
  if (contents.get("brief.md") !== task || !result?.trim()) throw Error("proof")
  return result
}
