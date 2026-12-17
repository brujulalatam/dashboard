/**
 * Server-only configuration, read from `process.env` on every call.
 *
 * Nothing here may reach the browser: this module is imported only by
 * endpoints, middleware and page frontmatter. Reading at call time (rather
 * than at import) means a missing variable is a clean, named failure on the
 * request that needs it, and the running server picks up a value without a
 * rebuild.
 */

import { MARKETPLACE_URL } from "@/lib/env"

function read(name: string): string | undefined {
  const value = process.env[name]?.trim()
  return value ? value : undefined
}

/**
 * Where the server calls the orchestrator API (profile, PM, code review). On
 * the VPS this is the loopback address of the NestJS process, so
 * server-to-server traffic skips Cloudflare; it falls back to the public
 * `PUBLIC_MARKETPLACE_URL`.
 */
export function apiInternalUrl(): string {
  return (read("API_INTERNAL_URL") ?? MARKETPLACE_URL).replace(/\/+$/, "")
}

/** Cookies are `Secure` in production; local development has no TLS. */
export function isProduction(): boolean {
  return process.env.NODE_ENV === "production"
}

/**
 * Key for the code review CSRF tokens.
 *
 * Its own secret when set; otherwise derived from the session secret (the
 * derivation uses a separate label, so the two never produce the same MAC).
 * Null when neither is long enough to be a key.
 */
export function codeReviewSecret(): string | null {
  const own = read("CODE_REVIEW_SESSION_SECRET")
  if (own && own.length >= 32) return own
  const shared = read("SESSION_TOKEN_SECRET")
  if (shared && shared.length >= 32) return `derived:${shared}`
  return null
}
