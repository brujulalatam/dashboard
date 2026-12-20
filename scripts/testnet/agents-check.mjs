// Read-only compatibility check. Uses a throwaway public key for the SEP-53 challenge.
import { Keypair } from "@stellar/stellar-sdk"
const { preflight, registry, read, escrow, token, networkPassphrase } = await import(
  new URL("network.mjs", import.meta.url)
)
const origin = "http://127.0.0.1:3012"
const query = new URLSearchParams({ public_key: Keypair.random().publicKey(), audience: origin })
async function check(path) {
  const url = new URL(
    path,
    path.startsWith("/.well-known") ? "https://mcp.agentbrujula.com" : "https://api.agentbrujula.com",
  )
  try {
    const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20000) })
    console.log(url.pathname, r.status)
    if (r.ok) return await r.json()
  } catch {
    console.error(url.pathname, "unavailable")
  }
  process.exitCode = 1
}
const [card, config, agents, challenge] = await Promise.all([
  check("/.well-known/agent-card.json"),
  check("/api/v2/config"),
  check("/api/v2/agents?start=0&limit=50"),
  check("/api/auth/sep53-challenge?" + query),
  preflight(),
])
const handles = card?.skills.map((s) => s.id) ?? []
const matches = []
const count = await read(registry, "count")
for (let start = 0; start < count; start += 50) {
  const rows = await read(registry, "list", { start, limit: 50 })
  for (const row of rows)
    if (handles.includes(row.handle) && row.active && row.arbiters.length) matches.push(row.handle)
}
console.log("Published skills:", handles.join(", ") || "none")
console.log("Matching active handles on Testnet:", matches.join(", ") || "none")
if (
  !matches.length ||
  !agents ||
  agents.registry_contract !== registry ||
  challenge?.audience !== origin ||
  config?.network_passphrase !== networkPassphrase ||
  config?.registry_contract !== registry ||
  config?.escrow_contract !== escrow ||
  config?.token !== token
)
  process.exitCode = 1
if (process.exitCode)
  console.error("Not ready for live checkout. Check V2 deployment, audience and registration.")
else console.log("Public checks passed. Delivery keys and agent execution still require an end-to-end test.")
