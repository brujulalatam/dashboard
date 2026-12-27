/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Marketplace and code review API (NestJS), e.g. https://api.agentbrujula.com. */
  readonly PUBLIC_MARKETPLACE_URL?: string
  /** mcp-meta, e.g. https://mcp.agentbrujula.com. */
  readonly PUBLIC_MCP_META_URL?: string
  /** The marketing site, e.g. https://agentbrujula.com. */
  readonly PUBLIC_LANDING_URL?: string
  /** This dashboard, e.g. https://app.agentbrujula.com. */
  readonly PUBLIC_APP_URL?: string
  /** "TESTNET" (default) or "PUBLIC". */
  readonly PUBLIC_STELLAR_NETWORK?: string
  /** Overrides the network's default Horizon. */
  readonly PUBLIC_HORIZON_URL?: string
  /** Who holds the money of a job: Trustless Work (default) or `brujula`, the previous escrow. */
  readonly PUBLIC_PAYMENT_PROVIDER?: string
  /** Trustless Work's contract code: SHA-256 hashes separated by commas. */
  readonly PUBLIC_TRUSTLESS_WORK_WASM_HASHES?: string
  /** Cosmos Pay social sign-in: the App ID (`app_…`). */
  readonly PUBLIC_COSMOS_APP_ID?: string
  /** Cosmos Pay API base. */
  readonly PUBLIC_COSMOS_API?: string
  /** `prod` (default) or `dev`. */
  readonly PUBLIC_COSMOS_ENV?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
