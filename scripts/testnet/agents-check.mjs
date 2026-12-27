// Read-only compatibility check. Uses a throwaway public key for the SEP-53 challenge.
import { Keypair } from "@stellar/stellar-sdk"
const { preflight, registry, read, escrow, token, networkPassphrase } = await import(
  new URL("network.mjs", import.meta.url)
)
const origin = "http://127.0.0.1:3012"
async function check(path, body) {
  const url = new URL(
    path,
    path.startsWith("/.well-known") ? "https://mcp.agentbrujula.com" : "https://api.agentbrujula.com",
  )
  try {
    const r = await fetch(url, {
      ...(body && { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    })
    console.log(url.pathname, r.status)
    if (r.ok) {
      const answer = await r.json()
      return path.startsWith("/api/") ? answer.data : answer
    }
  } catch {
    console.error(url.pathname, "unavailable")
  }
  process.exitCode = 1
}
const [card, config, agents, challenge] = await Promise.all([
  check("/.well-known/agent-card.json"),
  check("/api/v2/escrows/config"),
  check("/api/v2/agents?limit=50"),
  check("/api/v2/sessions/challenges", { wallet: Keypair.random().publicKey(), audience: origin }),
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
  !agents?.items.length ||
  challenge?.audience !== origin ||
  config?.network_passphrase !== networkPassphrase ||
  config?.registry_contract !== registry ||
  config?.escrow_contract !== escrow ||
  config?.usdc_contract !== token
)
  process.exitCode = 1
if (process.exitCode)
  console.error("Not ready for live checkout. Check V2 deployment, audience and registration.")
else console.log("Public checks passed. Delivery keys and agent execution still require an end-to-end test.")
