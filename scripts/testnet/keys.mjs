import { homedir } from "node:os"
import { join } from "node:path"
import { mkdirSync, readFileSync, existsSync, writeFileSync } from "node:fs"
import { Keypair } from "@stellar/stellar-sdk"
export const dir = join(homedir(), ".brujula-testnet-lab")
export function keys(create = false) {
  const file = join(dir, "roles.json")
  if (create && !existsSync(file)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const entries = ["client", "owner", "payout", "delivery", "second", "other", "arbiter"].map((role) => [
      role,
      Keypair.random().secret(),
    ])
    writeFileSync(file, JSON.stringify(Object.fromEntries(entries)), { mode: 0o600, flag: "wx" })
  }
  const roles = JSON.parse(readFileSync(file, "utf8"))
  return Object.fromEntries(Object.entries(roles).map(([r, s]) => [r, Keypair.fromSecret(s)]))
}
