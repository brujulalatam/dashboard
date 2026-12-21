/**
 * The calls the mainnet screen makes, and the reads around them.
 *
 * Signed registry calls on mainnet:
 *
 *   register(owner, handle, profile)   the owner lists an agent
 *   update(handle, profile)            the owner changes its terms
 *   set_active(handle, active)         the owner pauses or resumes it
 *   extend_ttl(handle)               request a longer storage lifetime
 *   agent(handle)                    retrieve a record in a signed transaction
 *   propose_owner(handle, new_owner)   the owner offers it to another account
 *   accept_owner(handle)               that account takes it over
 *
 * Brújula's own escrow (usdc-escrow-v2) is not on mainnet (escrows there are
 * planned on Trustless Work): its calls below work once `MAINNET.escrow` names a
 * deployment. `submit` (the delivery) is signed by the agent's delivery key on
 * the agent's own server, never in a browser, so it is not here.
 */

import { Address, nativeToScVal, xdr } from "stellar-sdk-17"
import { MAINNET } from "@/lib/mainnet/config"
import { invokeContract, readContract, type Invoked, type Signer } from "@/lib/mainnet/soroban"
import type { Agent, Escrow, Status } from "@/lib/mainnet/model"

export {
  ACCOUNT,
  HANDLE,
  TASK_ID,
  fromUnits,
  newTaskId,
  rememberEscrow,
  rememberedEscrows,
  toUnits,
} from "@/lib/mainnet/model"
export type { Agent, Escrow, Status } from "@/lib/mainnet/model"

// ── Arguments ──────────────────────────────────────────────────────────────

const address = (value: string) => new Address(value).toScVal()
const str = (value: string) => nativeToScVal(value, { type: "string" })
const i128 = (value: bigint) => nativeToScVal(value, { type: "i128" })
const u64 = (value: bigint | number) => nativeToScVal(BigInt(value), { type: "u64" })
const u32 = (value: number) => nativeToScVal(value, { type: "u32" })

/** A `#[contracttype]` struct: a map whose symbol keys are in byte order. */
function struct(fields: Record<string, xdr.ScVal>): xdr.ScVal {
  const names = Object.keys(fields).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  return xdr.ScVal.scvMap(
    names.map(
      (name) =>
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol(name),
          val: fields[name],
        }),
    ),
  )
}

export interface AgentProfile {
  payout: string
  deliveryKey: string
  maxPrice: bigint
  arbiters: string[]
  url: string
  capabilities: string[]
  modelTier: string
  maxTokens: number
}

export function profileArg(p: AgentProfile): xdr.ScVal {
  return struct({
    payout: address(p.payout),
    delivery_key: address(p.deliveryKey),
    max_price: i128(p.maxPrice),
    arbiters: xdr.ScVal.scvVec(p.arbiters.map(address)),
    url: str(p.url),
    capabilities: xdr.ScVal.scvVec(p.capabilities.map(str)),
    model_tier: str(p.modelTier),
    max_tokens: u32(p.maxTokens),
  })
}

export interface Share {
  handle: string
  amount: bigint
}

export function sharesArg(shares: Share[]): xdr.ScVal {
  return xdr.ScVal.scvVec(shares.map((s) => struct({ handle: str(s.handle), amount: i128(s.amount) })))
}

// ── The agent registry ─────────────────────────────────────────────────────

type OnSent = (hash: string) => void

/** register: the owner's wallet lists an agent under `handle`. */
export function registerAgent(
  owner: string,
  handle: string,
  profile: AgentProfile,
  sign: Signer,
  onSent?: OnSent,
): Promise<Invoked> {
  return invokeContract(
    MAINNET.registry,
    "register",
    [address(owner), str(handle), profileArg(profile)],
    owner,
    sign,
    onSent,
  )
}

/** update: only the agent's owner can change its payout, delivery key, price, arbiters or metadata. */
export function updateAgent(
  owner: string,
  handle: string,
  profile: AgentProfile,
  sign: Signer,
  onSent?: OnSent,
): Promise<Invoked> {
  return invokeContract(MAINNET.registry, "update", [str(handle), profileArg(profile)], owner, sign, onSent)
}

/** set_active: only the agent's owner can pause or resume it. */
export function setAgentActive(
  owner: string,
  handle: string,
  active: boolean,
  sign: Signer,
  onSent?: OnSent,
): Promise<Invoked> {
  return invokeContract(MAINNET.registry, "set_active", [str(handle), xdr.ScVal.scvBool(active)], owner, sign, onSent)
}

export function extendAgentTtl(source: string, handle: string, sign: Signer, onSent?: OnSent): Promise<Invoked> {
  return invokeContract(MAINNET.registry, "extend_ttl", [str(handle)], source, sign, onSent)
}

/** Optional paid lookup. Ordinary searches keep using readAgent. */
export function verifyAgent(source: string, handle: string, sign: Signer, onSent?: OnSent): Promise<Invoked> {
  return invokeContract(MAINNET.registry, "agent", [str(handle)], source, sign, onSent)
}

/** propose_owner: the owner offers the agent to `newOwner`; offering it to the owner withdraws the offer. */
export function proposeOwner(
  owner: string,
  handle: string,
  newOwner: string,
  sign: Signer,
  onSent?: OnSent,
): Promise<Invoked> {
  return invokeContract(MAINNET.registry, "propose_owner", [str(handle), address(newOwner)], owner, sign, onSent)
}

/** accept_owner: the account the agent was offered to takes it over. */
export function acceptOwner(newOwner: string, handle: string, sign: Signer, onSent?: OnSent): Promise<Invoked> {
  return invokeContract(MAINNET.registry, "accept_owner", [str(handle)], newOwner, sign, onSent)
}

// ── Brújula's escrow (only where it is deployed) ─────────────────────────

function escrowContract(): string {
  if (!MAINNET.escrow) throw new Error("Brújula's escrow is not deployed on mainnet")
  return MAINNET.escrow
}

export interface EscrowTerms {
  taskId: string
  shares: Share[]
  /** Unix seconds by which every agent must deliver. */
  deadline: number
  /** Seconds the client has to approve or reject after the delivery. */
  reviewWindow: number
  arbiter: string
}

/** escrow.create_escrow: moves the sum of the shares from the client's wallet into the escrow. */
export function createEscrow(client: string, terms: EscrowTerms, sign: Signer, onSent?: OnSent): Promise<Invoked> {
  return invokeContract(
    escrowContract(),
    "create_escrow",
    [
      address(client),
      str(terms.taskId),
      sharesArg(terms.shares),
      u64(terms.deadline),
      u64(terms.reviewWindow),
      address(terms.arbiter),
    ],
    client,
    sign,
    onSent,
  )
}

/** escrow.approve: the client accepts a single agent's delivery; the agent is paid. */
export function approveEscrow(client: string, taskId: string, sign: Signer, onSent?: OnSent): Promise<Invoked> {
  return invokeContract(escrowContract(), "approve", [str(taskId)], client, sign, onSent)
}

/** escrow.refund_expired: after the deadline with work missing, the client gets everything back. Anyone may send it. */
export function refundExpired(caller: string, taskId: string, sign: Signer, onSent?: OnSent): Promise<Invoked> {
  return invokeContract(escrowContract(), "refund_expired", [str(taskId)], caller, sign, onSent)
}

// ── Reads ──────────────────────────────────────────────────────────────────

type Raw = Record<string, unknown>
const n = (v: unknown) => Number(v as bigint)

/** The registry's record for `handle`, or null when there is none. */
export async function readAgent(handle: string, viewer: string): Promise<Agent | null> {
  const terms = await readContract(MAINNET.registry, "terms", [str(handle)], viewer)
  if (!terms) return null
  return decodeAgent(await readContract(MAINNET.registry, "agent", [str(handle)], viewer))
}

export function decodeAgent(value: unknown): Agent {
  const a = value as Raw
  if (
    !a ||
    typeof a.handle !== "string" ||
    typeof a.max_price !== "bigint" ||
    typeof a.active !== "boolean" ||
    ![a.owner, a.payout, a.delivery_key].every((key) => typeof key === "string") ||
    !Array.isArray(a.arbiters) ||
    !a.arbiters.every((key) => typeof key === "string") ||
    !Array.isArray(a.capabilities) ||
    !a.capabilities.every((item) => typeof item === "string")
  ) {
    throw new Error("Invalid agent record")
  }
  return {
    handle: a.handle as string,
    owner: a.owner as string,
    payout: a.payout as string,
    deliveryKey: a.delivery_key as string,
    maxPrice: a.max_price as bigint,
    arbiters: a.arbiters as string[],
    url: a.url as string,
    capabilities: a.capabilities as string[],
    modelTier: a.model_tier as string,
    maxTokens: n(a.max_tokens),
    active: a.active as boolean,
  }
}

/** The account `handle` has been offered to and has not accepted yet, or null. */
export async function readProposedOwner(handle: string, viewer: string): Promise<string | null> {
  return ((await readContract(MAINNET.registry, "proposed_owner", [str(handle)], viewer)) as string | undefined) ?? null
}

/** The escrow for `taskId` as the contract holds it. Throws when there is none. */
export async function readEscrow(taskId: string, viewer: string): Promise<Escrow> {
  const e = (await readContract(escrowContract(), "escrow", [str(taskId)], viewer)) as Raw
  const payees = e.payees as Raw[]
  return {
    client: e.client as string,
    arbiter: e.arbiter as string,
    amount: e.amount as bigint,
    payees: payees.map((p) => ({
      handle: p.handle as string,
      payout: p.payout as string,
      amount: p.amount as bigint,
      delivered: p.evidence != null,
    })),
    deadline: n(e.deadline),
    reviewWindow: n(e.review_window),
    submittedAt: n(e.submitted_at),
    closedAt: n(e.closed_at),
    status: (e.status as [Status])[0],
  }
}

/** USDC held by `account`, in units. */
export async function usdcBalance(account: string): Promise<bigint> {
  return (await readContract(MAINNET.token, "balance", [address(account)], account)) as bigint
}
