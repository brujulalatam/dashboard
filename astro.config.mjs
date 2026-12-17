// @ts-check
import { fileURLToPath } from "node:url"
import node from "@astrojs/node"
import react from "@astrojs/react"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "astro/config"
import { loadEnv } from "vite"

const env = { ...loadEnv(process.env.NODE_ENV ?? "production", process.cwd(), ""), ...process.env }

/**
 * The dashboard's own public address.
 *
 * Behind nginx and Cloudflare the server sees plain http on localhost, so
 * `X-Forwarded-Host`/`X-Forwarded-Proto` are only trusted for this host:
 * that keeps `Astro.url` (and with it the origin check on form posts) right
 * in production without letting a request pick its own host.
 */
const appUrl = new URL(env.PUBLIC_APP_URL || "https://app.agentbrujula.com")

export default defineConfig({
  site: appUrl.origin,
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [react()],
  server: { port: 3002 },
  // Every page is rendered on demand, so the browser never needs Astro's
  // prefetch or its dev toolbar in front of real users.
  devToolbar: { enabled: false },
  security: {
    // Form posts (the code review actions, sign out) must come from this
    // origin; Astro answers 403 to anything else before a page runs.
    checkOrigin: true,
    allowedDomains: [{ hostname: appUrl.hostname, protocol: appUrl.protocol.replace(":", "") }],
  },
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
  },
})
