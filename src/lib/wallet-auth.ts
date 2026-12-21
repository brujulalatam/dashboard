/**
 * Wallet auth for marketplace endpoints — session-token flow.
 *
 * Prior design: every protected request prompted Freighter to sign a fresh
 * challenge (single-use nonce). Result: 6 modals per hire flow.
 *
 * Current design:
 *   1. First protected call: exchange a signed challenge for a 1-hour JWT
 *      and a refresh token (POST /api/auth/session). The dashboard server
 *      keeps both in httpOnly cookies; the JWT is cached in sessionStorage.
 *   2. Subsequent calls: return cached `Bearer <jwt>` — zero Freighter prompts.
 *   3. No cached JWT (a new tab, the hour is over) or a 401: first ask our
 *      server for the session's current JWT (POST /api/session/refresh, which
 *      renews it with the refresh token when needed). Only when there is no
 *      session left does the wallet sign again. Retry once.
 *
 * Cache scope: sessionStorage (cleared on tab close). JWT expiry honored
 * with a 30-second safety margin to avoid mid-request expiry.
 */

import { getSavedWallet, signMessage, getPublicKey } from "@/lib/wallet";
import { marketplaceNetwork } from "@/lib/stellar-env";
import { signInMessage } from "@/lib/sep53";
import { MARKETPLACE_URL, STELLAR_NETWORK } from "@/lib/env";

const MARKETPLACE_API = MARKETPLACE_URL;

const SESSION_KEY = "wallet_session_jwt_sep53:" + STELLAR_NETWORK;
const ADDRESS_KEY = "wallet_session_address:" + STELLAR_NETWORK;
const SESSION_EXP_KEY = "wallet_session_jwt_sep53_exp:" + STELLAR_NETWORK;
const EXPIRY_SAFETY_MARGIN_SECONDS = 30;

function getCachedToken(publicKey: string): string | null {
  if (typeof window === "undefined") return null;
  const token = sessionStorage.getItem(SESSION_KEY);
  const expStr = sessionStorage.getItem(SESSION_EXP_KEY);
  if (!token || !expStr || sessionStorage.getItem(ADDRESS_KEY) !== publicKey) return null;
  const expEpoch = parseInt(expStr, 10);
  if (!Number.isFinite(expEpoch)) {
    return null;
  }
  // Honor safety margin: treat as expired if within N seconds of real expiry
  if (Date.now() / 1000 > expEpoch - EXPIRY_SAFETY_MARGIN_SECONDS) {
    return null;
  }
  return token;
}

function setCachedToken(token: string, expiresInSeconds: number): void {
  if (typeof window === "undefined") return;
  const expEpoch = Math.floor(Date.now() / 1000) + expiresInSeconds;
  revision++;
  sessionStorage.setItem(SESSION_KEY, token);
  sessionStorage.setItem(SESSION_EXP_KEY, String(expEpoch));
}

/** Explicit logout cancels all pending logins, unlike a rejected token. */
export async function clearSessionToken(): Promise<void> {
  if (typeof window === "undefined") return;
  generation++;
  exchanges.clear();
  await removeSession();
}

async function removeSession(): Promise<void> {
  sessionStorage.removeItem(ADDRESS_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_EXP_KEY);
  // The cookie has to go too, or signing out would leave the server still
  // treating the next request as authenticated.
  await fetch("/api/session", { method: "DELETE" }).catch(() => {});
}

const RESUME_LOCK = "brujula-session-resume";

/**
 * The JWT of the session the cookies hold, renewed by our server when it
 * needs it, or null when there is none for this wallet. One tab at a time
 * (Web Locks), so two tabs never spend the same refresh token.
 */
async function resume(publicKey: string): Promise<{ token: string; expiresIn: number } | null> {
  const ask = async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await fetch("/api/session/refresh", { method: "POST", cache: "no-store" }).catch(() => null);
      // 409: another request renewed it a moment ago; its cookies arrive shortly.
      if (response?.status === 409 && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 800));
        continue;
      }
      if (!response?.ok) return null;
      const body = (await response.json().catch(() => null)) as { address?: unknown; token?: unknown; expires_in?: unknown } | null;
      if (body?.address !== publicKey || typeof body.token !== "string" || !body.token) return null;
      const expiresIn = Number(body.expires_in);
      if (!Number.isSafeInteger(expiresIn) || expiresIn <= EXPIRY_SAFETY_MARGIN_SECONDS) return null;
      return { token: body.token, expiresIn };
    }
    return null;
  };
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  return locks ? locks.request(RESUME_LOCK, ask) : ask();
}

// Inflight exchange dedupe: if N concurrent calls hit a cold cache, they
// all await the same Freighter prompt instead of triggering N prompts.
const exchanges = new Map<string, Promise<string>>();

let generation = 0;
let revision = 0;

type Authorization = {
  header: string;
  publicKey: string;
  generation: number;
  revision: number;
};

async function exchange(publicKey: string, assertCurrent: () => Promise<void>): Promise<string> {
  const network = marketplaceNetwork();
  const origin = window.location.origin;
  const params = new URLSearchParams({ public_key: publicKey, audience: origin });
  const response = await fetch(MARKETPLACE_API + "/api/auth/sep53-challenge?" + params, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Stellar challenge HTTP " + response.status);
  const message = signInMessage(await response.json(), publicKey, origin, network);
  await assertCurrent();
  const signature = await signMessage(message, publicKey);
  await assertCurrent();

  const post = (url: string, body: object) =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const result = await post(MARKETPLACE_API + "/api/auth/session", { publicKey, message, signature });
  if (!result.ok) throw new Error("Stellar session HTTP " + result.status);
  const { token, expires_in, refresh_token } = await result.json();
  if (!token || typeof token !== "string" || !Number.isSafeInteger(expires_in) || expires_in <= 0)
    throw new Error("Invalid Stellar session");
  await assertCurrent();
  // The refresh token goes straight to our server's httpOnly cookie and is not kept here.
  const cookie = await post("/api/session", typeof refresh_token === "string" ? { token, refresh_token } : { token });
  if (!cookie.ok || (await cookie.json()).address !== publicKey)
    throw new Error("Dashboard session could not be established");
  await assertCurrent();
  sessionStorage.setItem(ADDRESS_KEY, publicKey);
  setCachedToken(token, expires_in);
  return token;
}

/**
 * Returns the Authorization header value for protected marketplace API
 * calls. Format: `Bearer <jwt>`. Cached in sessionStorage for ~1 hour;
 * subsequent calls within the window do NOT prompt Freighter.
 *
 * Callers: `headers: { Authorization: await getWalletAuthHeader() }`
 *
 * Use walletAuthFetch for protected endpoints that need automatic 401 recovery.
 */
export async function getWalletAuthHeader(forceLogin = false): Promise<string> {
  return (await authorize(forceLogin)).header;
}

async function authorize(forceLogin: boolean, rejected?: Authorization): Promise<Authorization> {
  // An already connected extension may have no persisted selection. Keep
  // that address tab-scoped and recheck it before trusting the cached JWT.
  const started = generation;
  const saved = getSavedWallet();
  const publicKey = saved ?? (await getPublicKey());
  if (!publicKey) throw new Error("No active wallet");

  if (rejected && (rejected.publicKey !== publicKey || rejected.generation !== started))
    throw new Error("Wallet changed during sign-in");

  function checkSelection(current: string) {
    if (started !== generation || current !== publicKey || getSavedWallet() !== saved)
      throw new Error("Wallet changed during sign-in");
  }
  const assertCurrent = async () => checkSelection(saved ?? (await getPublicKey()));
  checkSelection(publicKey);
  const authorization = (token: string): Authorization => ({
    header: "Bearer " + token,
    publicKey,
    generation: started,
    revision,
  });
  // A delayed 401 must not invalidate a replacement, even if both JWTs are identical.
  const renew =
    rejected !== undefined &&
    rejected.revision === revision &&
    rejected.header === "Bearer " + sessionStorage.getItem(SESSION_KEY);
  const cached = forceLogin || renew ? null : getCachedToken(publicKey);
  if (cached) return authorization(cached);

  let pending = exchanges.get(publicKey);
  if (!pending) {
    // Share the resume as well as signing. The cookie is never removed here: a
    // failed or cancelled signature must not sign anyone out, and a successful
    // one replaces it.
    const start = async () => {
      if (!forceLogin) {
        const current = await resume(publicKey);
        await assertCurrent();
        // A JWT the API just refused is no use again: sign instead.
        if (current && !(renew && rejected?.header === "Bearer " + current.token)) {
          sessionStorage.setItem(ADDRESS_KEY, publicKey);
          setCachedToken(current.token, current.expiresIn);
          return current.token;
        }
      }
      return exchange(publicKey, assertCurrent);
    };
    pending = start().finally(() => {
      if (exchanges.get(publicKey) === pending) exchanges.delete(publicKey);
    });
    exchanges.set(publicKey, pending);
  }
  return authorization(await pending);
}

/**
 * Fetch wrapper that handles wallet auth + transparent 401 retry.
 *
 * Behavior:
 *   1. Attaches Authorization: Bearer <jwt> from cache (or one-time
 *      challenge exchange if cache is cold).
 *   2. If response is 401, clears the cached JWT, re-exchanges (which
 *      triggers ONE Freighter prompt), and retries the request once.
 *   3. Second 401 (or any other error) propagates to the caller.
 *
 * Use this for all protected marketplace endpoints. Callers don't have
 * to think about session caching or token refresh — the wrapper handles it.
 *
 * Concurrent requests share one in-flight exchange (see exchanges
 * above) so 10 parallel calls with cold cache = 1 Freighter prompt, not 10.
 */
export async function walletAuthFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const attempt = (auth: Authorization) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", auth.header);
    return fetch(input, { ...init, headers });
  };

  const auth = await authorize(false);
  const response = await attempt(auth);
  if (response.status !== 401 || auth.generation !== generation) return response;
  return attempt(await authorize(false, auth));
}
