import { agentAccess, invalidateAccess } from "@/lib/agent-session"
export { forgetRemote } from "@/lib/agent-session"
import { Networks } from "@stellar/stellar-sdk"
import { MARKETPLACE_URL } from "@/lib/env"
import { realAgents } from "@/lib/local-demo"
import { signInMessage } from "@/lib/sep53"
import { contract, readEntries } from "@/lib/evidence-rpc"
import { registry } from "@/lib/public-activity"
import { canonical, hex, inspectEvidence, parseEvidence } from "@/lib/evidence"
import { units, type Terms, type Action } from "@/lib/escrow-demo"
import type { RegistryAgent } from "@/lib/registry"

export function verifyDeployment(config: Record<string, unknown>) {
  const hashes = config.wasm_hashes as Record<string, string> | undefined
  if (
    config.network !== "testnet" ||
    config.network_passphrase !== Networks.TESTNET ||
    config.escrow_contract !== contract ||
    config.registry_contract !== registry ||
    config.token !== "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA" ||
    hashes?.registry !== "75ccd0920aee9615e77df950f0f01140fc3662999ee12a215181e6f12a8ae068" ||
    hashes.escrow !== "be269a87323c3f3b7a59a219be079894d6e1028c601e3bc3cf3883c00197bfee"
  )
    throw Error("deployment")
}
export async function verifyAgents(rows: RegistryAgent[], signal: AbortSignal) {
  const map = await readEntries<Omit<RegistryAgent, "max_price"> & { max_price: bigint }>(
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
      String(live.max_price) === a.max_price &&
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
  const result = await fetch(MARKETPLACE_URL + "/api/" + path, {
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    signal: AbortSignal.timeout(path.endsWith("/execute") ? 365000 : 32000),
    cache: "no-store",
    redirect: "error",
    credentials: "omit",
  })
  if (!result.ok) {
    if (token && (result.status === 401 || result.status === 403)) invalidateAccess(token)
    throw Error(path.startsWith("auth/") || result.status === 401 ? "auth" : "remote")
  }
  return result
}
async function login(source: string, current: () => Promise<string>) {
  return agentAccess(source, current, async () => {
    const audience = location.origin
    const challenge = await request(
      "auth/sep53-challenge?" + new URLSearchParams({ public_key: source, audience }),
    )
    const message = signInMessage(await challenge.json(), source, audience, "testnet")
    const { signMessage } = await import("@stellar/freighter-api")
    if ((await current()) !== source) throw Error("account")
    const signed = await signMessage(message, { address: source, networkPassphrase: Networks.TESTNET })
    if (signed.error || !signed.signedMessage) throw Error("cancel")
    if (signed.signerAddress !== source || (await current()) !== source) throw Error("account")
    const signature =
      typeof signed.signedMessage === "string"
        ? signed.signedMessage
        : signed.signedMessage.toString("base64")
    return (await request("auth/session", { publicKey: source, message, signature })).json()
  })
}
export async function remoteBuild(
  source: string,
  input: Terms | { action: Action; id: string },
  reason: string | undefined,
  current: () => Promise<string>,
) {
  verifyDeployment(await (await request("v2/config")).json())
  const action = "action" in input
  const res = action
    ? await request("v2/escrows/" + input.id + "/build", { source, action: input.action, reason })
    : await request("v2/escrows/build-create", input, await login(source, current))
  const b = await res.json()
  if (
    !/^v2-[0-9a-f]{24}$/.test(b.task_id) ||
    b.source !== source ||
    b.network_passphrase !== Networks.TESTNET ||
    b.contract_id !== contract ||
    !Array.isArray(b.other_signers) ||
    b.other_signers.length ||
    b.function !== (action ? input.action : "create_escrow") ||
    (action
      ? b.task_id !== input.id
      : b.review_window_seconds !== input.review_window_seconds ||
        units(b.amount_usdc) !== input.shares.reduce((sum, x) => sum + units(x.amount_usdc), 0n))
  )
    throw Error("deployment")
  return { id: b.task_id as string, xdr: b.unsigned_xdr as string, deadline: b.deadline_unix ?? 0 }
}
export function completed(stream: string) {
  const frames = stream
    .split(/\r?\n\r?\n/)
    .filter((x) => x.trim())
    .map((x) => JSON.parse(x.replace(/^data:\s*/, "")))
  const final = frames.at(-1)
  return (
    final?.type === "complete" &&
    !frames.some((x) => x.type === "error") &&
    Number.isInteger(final.data?.expected) &&
    final.data.expected > 0 &&
    final.data.delivered === final.data.expected
  )
}
export async function remoteExecute(
  id: string,
  source: string,
  current: () => Promise<string>,
  task: string,
) {
  const token = await login(source, current)
  const path = "v2/escrows/" + id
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
    if (!completed(await stream.text())) throw Error("remote")
    row = await load()
  }
  if (!["Submitted", "Released", "Disputed", "Resolved"].includes(row.status[0])) throw Error("remote")
  return Promise.all(
    row.payees.map(async (p) => {
      if (!p.evidence) throw Error("proof")
      const anchor = hex(p.evidence)
      const url = path + "/evidence/" + encodeURIComponent(p.handle)
      const { document } = await (await request(url)).json()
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
      const bytes = new Uint8Array(await (await request(url + "/zip", undefined, token)).arrayBuffer())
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
