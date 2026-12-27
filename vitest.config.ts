/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config"

/**
 * Vitest through Astro's Vite config, so `.astro` components, the `@/`
 * alias and `import.meta.env` resolve exactly as in the app. Component and
 * screen tests run in jsdom; files that render Astro pages on the server
 * opt into the node environment with a `@vitest-environment node` comment.
 */
export default getViteConfig({
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    restoreMocks: false,
    // The wallet kit and Freighter ship CommonJS/UMD builds that Node cannot
    // read named exports from; letting Vite transform them matches the app.
    server: { deps: { inline: [/@creit\.tech\/stellar-wallets-kit/, /@stellar\/freighter-api/] } },
    env: {
      PUBLIC_MARKETPLACE_URL: "http://localhost:5050",
      PUBLIC_MCP_META_URL: "http://localhost:9876",
      PUBLIC_LANDING_URL: "https://agentbrujula.com",
      // `WASM_HASH` in src/test/payment-fixtures.ts.
      PUBLIC_TRUSTLESS_WORK_WASM_HASHES: "07".repeat(32),
      PUBLIC_APP_URL: "http://localhost:3002",
      PUBLIC_STELLAR_NETWORK: "TESTNET",
    },
  },
})
