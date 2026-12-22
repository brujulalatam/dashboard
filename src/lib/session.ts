/**
 * The session token, verified on the server.
 *
 * The marketplace issues a JWT when someone signs a wallet challenge
 * (`POST /api/auth/session` on the API): HS256, claims `sub` (the Stellar
 * address), `iat`, `exp` and `jti`. This verifies that token on the
 * dashboard's server, so a page can know *who* is calling before rendering.
 *
 * Why verify here rather than asking the API: every protected page checks the
 * session, and a round trip per page view to answer "is this person real"
 * would make every screen slower and give it a new way to break. The secret
 * is shared (both processes read `SESSION_TOKEN_SECRET`), so an HMAC check is
 * enough, and it is twenty lines of `node:crypto` rather than a dependency.
 *
 * Security notes, because this file is the lock:
 *
 *   - The algorithm is **fixed** at HS256 and the header's `alg` is ignored.
 *     Trusting it is how `{"alg":"none"}` forgeries get in.
 *   - The signature comparison is constant-time.
 *   - A token with no `sub` is rejected: the whole point is knowing who is
 *     asking.
 */

import { createHmac, timingSafeEqual } from "node:crypto"

const DEMO_IDENTITY = import.meta.env.DEV && import.meta.env.PUBLIC_LOCAL_IDENTITY === "1"

/** Same cookie name the session route sets. */
export const SESSION_COOKIE = DEMO_IDENTITY ? "brujula_demo_session" : "brujula_session"

/**
 * The refresh token of the session (`typ: refresh`), httpOnly too. It renews the
 * access token in `SESSION_COOKIE` without the wallet (`@/lib/session-renewal`)
 * and is never sent anywhere but our own server and, from there, the API.
 */
export const REFRESH_COOKIE = DEMO_IDENTITY ? "brujula_demo_refresh" : "brujula_refresh"

export type Session = {
  /** The Stellar address that signed the challenge. */
  address: string
  /** Expiry, seconds since the epoch. */
  expiresAt: number
}

/**
 * Why a token was refused.
 *
 * Kept separate from the message shown to a person: "no_session" means
 * "sign in", and "expired" means "sign in again", which are different
 * sentences even though both end in a 401.
 */
export type SessionFailure =
  | "no_session"
  | "malformed"
  | "bad_signature"
  | "expired"
  | "no_subject"
  | "no_secret"

export type SessionResult =
  | { ok: true; session: Session }
  | { ok: false; reason: SessionFailure }

function base64urlToBuffer(value: string): Buffer {
  // JWT uses base64url without padding; Buffer wants the padding back.
  const padded = value.replace(/-/g, "+").replace(/_/g, "/")
  return Buffer.from(padded.padEnd(Math.ceil(padded.length / 4) * 4, "="), "base64")
}

/**
 * The shared secret.
 *
 * Read on every call rather than at module load so a missing variable is a
 * clean 401 with a named reason instead of a crash at import time — and so
 * the dev server does not have to restart after the variable is added.
 */
function secret(): string | null {
  const value = process.env.SESSION_TOKEN_SECRET?.trim()
  return value && value.length >= 32 ? value : null
}

/**
 * The key of refresh tokens, derived from the shared secret so that a refresh
 * token never verifies as a session. Must match `SessionTokens.deriveKey` in
 * the API (`session-tokens.ts`): if the two differ, nobody can sign in.
 */
function refreshKey(shared: string): Buffer {
  return createHmac("sha256", shared).update("brujula-derived-key\nsession-refresh-token").digest()
}

/**
 * Verify a token and return who it belongs to.
 *
 * Never throws: every failure is a named reason, because a route that has to
 * wrap this in try/catch will eventually forget to.
 */
export function verifySession(token: string | undefined | null): SessionResult {
  return verifyToken(token, "access")
}

/** Verify a refresh token: same checks with its own key, and it must be one (`typ: refresh`). */
export function verifyRefreshToken(token: string | undefined | null): SessionResult {
  return verifyToken(token, "refresh")
}

function verifyToken(token: string | undefined | null, kind: "access" | "refresh"): SessionResult {
  if (!token) return { ok: false, reason: "no_session" }

  const shared = secret()
  if (!shared) return { ok: false, reason: "no_secret" }
  const key = kind === "refresh" ? refreshKey(shared) : shared

  const parts = token.split(".")
  if (parts.length !== 3) return { ok: false, reason: "malformed" }
  const [headerB64, payloadB64, signatureB64] = parts

  // HS256, fixed. The header is not consulted on purpose.
  const expected = createHmac("sha256", key)
    .update(`${headerB64}.${payloadB64}`)
    .digest()
  const given = base64urlToBuffer(signatureB64)

  // `timingSafeEqual` throws on a length mismatch, which is itself a signal
  // worth answering plainly rather than leaking as an exception.
  if (given.length !== expected.length) return { ok: false, reason: "bad_signature" }
  if (!timingSafeEqual(given, expected)) return { ok: false, reason: "bad_signature" }

  let payload: { sub?: unknown; exp?: unknown; typ?: unknown }
  try {
    payload = JSON.parse(base64urlToBuffer(payloadB64).toString("utf8"))
  } catch {
    return { ok: false, reason: "malformed" }
  }
  if (!payload || typeof payload !== "object") return { ok: false, reason: "malformed" }
  // A refresh token renews a session and is never one; an access token never renews.
  if (kind === "access" ? payload.typ !== undefined : payload.typ !== "refresh") return { ok: false, reason: "malformed" }

  const exp = typeof payload.exp === "number" ? payload.exp : 0
  // Checked after the signature: an expired token whose signature is forged
  // should read as forged, not as expired.
  if (!exp || Date.now() / 1000 >= exp) return { ok: false, reason: "expired" }

  const sub = typeof payload.sub === "string" ? payload.sub.trim() : ""
  if (!sub) return { ok: false, reason: "no_subject" }

  return { ok: true, session: { address: sub, expiresAt: exp } }
}

// Re-exported for server code that already imports it from here; browser code
// imports `@/lib/return-to` directly, which has no `node:crypto` in it.
export { safeReturnTo } from "@/lib/return-to"
