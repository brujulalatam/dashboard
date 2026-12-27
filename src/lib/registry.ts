import { realAgents } from "@/lib/local-demo"
import { verifyDeployment, verifyAgents } from "@/lib/remote-agents"
import { API_PATH, callApi, type Page } from "@/lib/api-answer"
import { MARKETPLACE_URL } from "@/lib/env"
import { units } from "@/lib/escrow-demo"
import { marketplaceNetwork } from "@/lib/stellar-env"
import type { Skill } from "@/lib/types"

export interface RegistryAgent {
  handle: string
  owner: string
  payout: string
  delivery_key: string
  arbiters: string[]
  capabilities: string[]
  active: boolean
  /** With decimals, as every amount of the API: "2.75". */
  max_price_usdc: string
  reputation: { completed: number; refunded: number; disputed: number }
}

export interface Listing extends Skill {
  record?: RegistryAgent
  available: boolean
}

const handlePattern = /^[a-z0-9-]{1,32}$/
const hidden = /^(test-|demo-|e2e-|tool-registry|httpcli)/
export function validHandle(id: string) {
  return handlePattern.test(id) && !hidden.test(id)
}

export function displayPrice(units: string) {
  const n = BigInt(units)
  const fraction = (n % 10000000n).toString().padStart(7, "0").replace(/0+$/, "")
  return String(n / 10000000n) + (fraction ? "." + fraction : "")
}

function checkAgent(a: RegistryAgent) {
  const r = a.reputation
  if (
    !handlePattern.test(a.handle) ||
    typeof a.active !== "boolean" ||
    typeof a.max_price_usdc !== "string" ||
    units(a.max_price_usdc) <= 0n ||
    ![a.owner, a.payout, a.delivery_key, ...a.arbiters].every(
      (v) => typeof v === "string" && /^[GC][A-Z2-7]{55}$/.test(v),
    ) ||
    !Array.isArray(a.capabilities) ||
    !a.capabilities.every((v) => typeof v === "string") ||
    ![r.completed, r.refunded, r.disputed].every((n) => Number.isSafeInteger(n) && n >= 0)
  )
    throw Error("Invalid registry data")
  return a
}
const read = <T>(path: string, signal: AbortSignal) => callApi<T>(MARKETPLACE_URL + API_PATH + path, { signal })

export async function readRegistry(signal: AbortSignal, handle?: string) {
  const network = marketplaceNetwork()
  const config = await read<{ network: string; registry_contract: string }>("/escrows/config", signal)
  if (realAgents) verifyDeployment(config)
  const contract = config.registry_contract
  if (config.network !== network || !/^C[A-Z2-7]{55}$/.test(contract))
    throw Error("Invalid Registry configuration")
  if (handle !== undefined) {
    if (!validHandle(handle)) return { contract, agents: [] }
    const agent = await read<RegistryAgent>("/agents/" + handle, signal)
    if (agent.handle !== handle) throw Error("Unexpected agent")
    const rows = [checkAgent(agent)]
    return { contract, agents: realAgents ? await verifyAgents(rows, signal) : rows }
  }
  const agents: RegistryAgent[] = []
  let total: number
  do {
    const page = await read<Page<RegistryAgent>>("/agents?limit=50&offset=" + agents.length, signal)
    if (
      page.offset !== agents.length ||
      !Number.isSafeInteger(page.total) ||
      page.total < 0 ||
      !Array.isArray(page.items) ||
      (!page.items.length && page.total > agents.length)
    )
      throw Error("Invalid registry page")
    total = page.total
    agents.push(...page.items.map(checkAgent))
  } while (agents.length < total)
  return { contract, agents: realAgents ? await verifyAgents(agents, signal) : agents }
}

export function mergeCatalogue(skills: Skill[], agents: RegistryAgent[]): Listing[] {
  const metadata = new Map(skills.filter((s) => validHandle(s.id)).map((s) => [s.id, s]))
  const registered = new Map(agents.filter((a) => validHandle(a.handle)).map((a) => [a.handle, a]))
  return [...new Set([...metadata.keys(), ...registered.keys()])]
    .map((id) => {
      const skill = metadata.get(id)
      const record = registered.get(id)
      return {
        id,
        name: skill?.name || id,
        description: skill?.description || "",
        examples: skill?.examples,
        record,
        tags: [...new Set([...(skill?.tags ?? []), ...(record?.capabilities ?? [])])],
        available: Boolean(skill && record?.active && record.arbiters.length),
      }
    })
    .sort((a, b) => Number(b.available) - Number(a.available) || a.name.localeCompare(b.name, "es"))
}
