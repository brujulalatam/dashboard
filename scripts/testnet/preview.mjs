// Keep all lab traffic isolated from production.
import { randomBytes } from "node:crypto"
const host = "127.0.0.1"
const remote = process.argv.includes("--agents")
const port = remote ? 3012 : 3011
const origin = "http://127.0.0.1:" + port
const api = remote ? origin + "/api/agents-bridge" : "http://127.0.0.1:5059"
Object.assign(process.env, {
  ASTRO_TELEMETRY_DISABLED: "1",
  PUBLIC_TESTNET_PREVIEW: "1",
  PUBLIC_REAL_AGENTS: remote ? "1" : "0",
  PUBLIC_LOCAL_IDENTITY: "0",
  PUBLIC_STELLAR_NETWORK: "TESTNET",
  PUBLIC_APP_URL: origin,
  PUBLIC_LANDING_URL: origin,
  PUBLIC_MARKETPLACE_URL: api,
  API_INTERNAL_URL: origin,
  PUBLIC_MCP_META_URL: api,
  PUBLIC_COSMOS_API: origin,
  PUBLIC_COSMOS_APP_ID: "",
  SESSION_TOKEN_SECRET: randomBytes(48).toString("hex"),
})
const lab = remote ? null : await (await import(new URL("lab.mjs", import.meta.url))).startLab(origin)
const { dev } = await import("astro")
const dashboard = await dev({
  server: { host, port },
  vite: {
    cacheDir: remote ? "node_modules/.vite-agents" : "node_modules/.vite-testnet",
    server: { strictPort: true },
  },
})
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    lab?.close()
    dashboard.stop()
  })
