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

/** Same cookie name the session route sets. */
export const SESSION_COOKIE = import.meta.env.DEV && import.meta.env.PUBLIC_LOCAL_IDENTITY === "1" ? "brujula_demo_session" : "brujula_session"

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
 * Verify a token and return who it belongs to.
 *
 * Never throws: every failure is a named reason, because a route that has to
 * wrap this in try/catch will eventually forget to.
 */
export function verifySession(token: string | undefined | null): SessionResult {
  if (!token) return { ok: false, reason: "no_session" }

  const key = secret()
  if (!key) return { ok: false, reason: "no_secret" }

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

  let payload: { sub?: unknown; exp?: unknown }
  try {
    payload = JSON.parse(base64urlToBuffer(payloadB64).toString("utf8"))
  } catch {
    return { ok: false, reason: "malformed" }
  }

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
