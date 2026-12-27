/**
 * Public configuration, the same in the browser and on the server.
 *
 * Every value here is a `PUBLIC_*` variable, which Vite writes into the
 * bundle at build time: none of them is a secret, and changing one means
 * building again (the Docker image takes them as build arguments). Server
 * secrets live in `@/lib/server-env`, which reads `process.env` at runtime
 * and is never imported by browser code.
 *
 * The defaults are production's, so a build with no `.env` talks to the live
 * services; `.env.example` lists the local ones.
 */

import { STELLAR_NETWORK } from "@/lib/stellar-env"

function url(value: string | undefined, fallback: string): string {
  return (value?.trim() || fallback).replace(/\/+$/, "")
}

/**
 * The orchestrator API (NestJS): the marketplace `/api/*` routes, the
 * profile, the PM and the code review API (`/v1/code-review`).
 */
export const MARKETPLACE_URL = url(import.meta.env.PUBLIC_MARKETPLACE_URL, "https://api.agentbrujula.com")

/**
 * mcp-meta: the agent card, A2A, `/v1/execute`, `/v1/tasks`,
 * `/v1/marketplace/*` and the deploy pipeline.
 */
export const MCP_META_URL = url(import.meta.env.PUBLIC_MCP_META_URL, "https://mcp.agentbrujula.com")

/** The marketing site; `/`, `/faq`, `/offer-your-agent` and `/get-started` live there. */
export const LANDING_URL = url(import.meta.env.PUBLIC_LANDING_URL, "https://agentbrujula.com")

/** This dashboard's own public address, for canonical links and the sitemap. */
export const APP_URL = url(import.meta.env.PUBLIC_APP_URL, "https://app.agentbrujula.com")

/** "TESTNET" (default) or "PUBLIC". */
export { STELLAR_NETWORK }

/** True when the app runs on Stellar mainnet. */
export const IS_MAINNET = STELLAR_NETWORK === "PUBLIC"

/** The network's name as people read it. */
export const NETWORK_LABEL = IS_MAINNET ? "Mainnet" : "Testnet"

/** stellar.expert for the current network. */
export const EXPLORER_URL = IS_MAINNET
  ? "https://stellar.expert/explorer/public"
  : "https://stellar.expert/explorer/testnet"

/** A link to the marketing site, for a path such as `/get-started`. */
export function landingUrl(path = "/"): string {
  return path === "/" ? `${LANDING_URL}/` : `${LANDING_URL}${path.startsWith("/") ? path : `/${path}`}`
}
