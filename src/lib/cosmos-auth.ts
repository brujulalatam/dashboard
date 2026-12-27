/**
 * Social sign-in with CosmosPay: Google, GitHub, X, Discord or an e-mailed
 * six-digit code.
 *
 * Docs: https://dev.cosmospay.lat/docs/auth/overview/ (sign-in, identity
 * tokens and the Wallet Sign-in API reference).
 *
 * What happens, end to end:
 *
 *   1. The person picks a provider. A popup opens on CosmosPay's sign-in
 *      (PKCE, S256), and this page polls until it is authorised, then claims
 *      the result with the verifier. The e-mail path sends a code instead.
 *   2. CosmosPay answers `ready` with who this is (e-mail, name) and a
 *      30-minute session token — or `verify_email`, which asks for a code.
 *   3. A Stellar wallet for this person is created on this device, or reused
 *      if this browser already holds one for that e-mail (lib/local-wallet).
 *      The key never leaves the browser.
 *   4. The wallet signs CosmosPay's fixed sign-in message and `finish` links
 *      it to the account, returning an identity token (EdDSA JWT, 1 hour).
 *
 * After that, Brújula's own session is the same as with Freighter: the
 * in-browser wallet signs the marketplace's challenge (lib/wallet-auth.ts).
 * CosmosPay proves who the person is; the marketplace still decides who is
 * signed in, so nothing about sessions changes on the server.
 *
 * Configuration (public values; none of them is a secret):
 *   PUBLIC_COSMOS_APP_ID   the App ID, `app_…`, from the dashboard
 *   PUBLIC_COSMOS_API      defaults to https://api.cosmospay.lat/cosmos-api
 *   PUBLIC_COSMOS_ENV      `prod` (default) or `dev`, for the shared key
 * The app's dashboard must list this site's origins (http://localhost:3002 and
 * https://app.agentbrujula.com) as allowed domains.
 */

import { STELLAR_NETWORK } from "@/lib/stellar-env"
import { createLocalWallet, findLocalWallet, signRawWithAddress } from "@/lib/local-wallet"

const APP_ID = import.meta.env.PUBLIC_COSMOS_APP_ID?.trim() || ""
const API = (import.meta.env.PUBLIC_COSMOS_API?.trim() || "https://api.cosmospay.lat/cosmos-api").replace(/\/$/, "")
const ENV = import.meta.env.PUBLIC_COSMOS_ENV?.trim() === "dev" ? "dev" : "prod"

/** Whether social sign-in can be offered at all. */
export function isCosmosConfigured(): boolean {
  return APP_ID.startsWith("app_")
}

export type Identity = {
  email: string
  name: string | null
  avatar: string | null
  method?: string
}

export type Providers = {
  sources: { id: string; name: string }[]
  email: boolean
  chains: string[]
}

type Ready = {
  status: "ready"
  identity: Identity
  account: "new" | "existing"
  sessionToken: string
  expiresInSeconds: number
}

/** Every answer a claim or a code can get. */
export type ClaimAnswer =
  | Ready
  | { status: "verify_email"; claimToken: string; email: string; expiresInSeconds?: number }
  | { status: "invalid"; attemptsLeft: number }
  | { status: "pending" | "expired" | "redeemed" | "locked" }
  | { status: "failed"; error?: string }

export type SignedIn = {
  address: string
  identity: Identity
  identityToken: string
  account: "new" | "existing"
}

/** A named failure, so the page can say something useful. */
export class CosmosError extends Error {
  constructor(
    public readonly code: string,
    message?: string,
  ) {
    super(message ?? code)
    this.name = "CosmosError"
  }
}

// ── Transport ────────────────────────────────────────────────────────────

let keyPromise: Promise<string> | null = null

/** CosmosPay's shared public key: the browser's API key, public on purpose. */
function publicKey(): Promise<string> {
  keyPromise ??= fetch(`${API}/v1/public-key?env=${ENV}`)
    .then(async (res) => {
      if (!res.ok) throw new CosmosError("public_key", `public-key ${res.status}`)
      const body = (await res.json()) as { apiKey?: unknown }
      if (typeof body.apiKey !== "string" || !body.apiKey) throw new CosmosError("public_key")
      return body.apiKey
    })
    .catch((err) => {
      keyPromise = null
      throw err
    })
  return keyPromise
}

async function cosmos<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  if (!isCosmosConfigured()) throw new CosmosError("not_configured")
  const key = await publicKey()
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: {
      Authorization: `Bearer ${key}`,
      "X-Cosmos-App": APP_ID,
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...init.headers,
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await res.text()
  let body: unknown
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = null
  }
  if (!res.ok) {
    const code =
      (body && typeof body === "object" && "error" in body && typeof (body as { error: unknown }).error === "string"
        ? (body as { error: string }).error
        : null) ?? `http_${res.status}`
    throw new CosmosError(code)
  }
  return body as T
}

// ── PKCE ─────────────────────────────────────────────────────────────────

function base64url(bytes: Uint8Array): string {
  let binary = ""
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

async function pkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)))
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))
  return { verifier, challenge: base64url(new Uint8Array(digest)) }
}

// ── Sign-in steps ────────────────────────────────────────────────────────

/** The providers this app enabled in the CosmosPay dashboard. */
export function getProviders(): Promise<Providers> {
  return cosmos<Providers>("/v1/wallet/auth/providers")
}

/**
 * Open the sign-in popup. Must be called inside the click handler, before
 * any `await`, or the browser blocks it.
 */
export function openSignInPopup(): Window | null {
  const width = 480
  const height = 680
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2))
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2))
  return window.open("", "cosmos-sign-in", `width=${width},height=${height},left=${left},top=${top}`)
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Sign in with a provider (`source` is an id from getProviders().sources).
 * Resolves with the claim's answer: `ready`, or `verify_email`.
 */
export async function signInWithSource(source: string, popup: Window, signal?: AbortSignal): Promise<ClaimAnswer> {
  const { verifier, challenge } = await pkce()
  const { state, authorizationUrl } = await cosmos<{ state: string; authorizationUrl: string }>(
    "/v1/wallet/auth/oauth/authorize",
    { body: { provider: "authentik", source, codeChallenge: challenge, codeChallengeMethod: "S256" } },
  )
  popup.location.href = authorizationUrl

  // Poll every two seconds. The handshake itself expires after ten minutes;
  // a popup closed by hand gives up sooner, after a short grace period in
  // which the provider's own callback may still land.
  let closedFor = 0
  for (;;) {
    if (signal?.aborted) throw new CosmosError("cancelled")
    await sleep(2000)
    const poll = await cosmos<{ status: string; error?: string; bound?: boolean }>(
      `/v1/wallet/auth/oauth/session/${encodeURIComponent(state)}`,
    )
    if (poll.status === "authorized") break
    if (poll.status === "failed") throw new CosmosError(poll.error || "failed")
    if (poll.status === "expired" || poll.status === "redeemed") throw new CosmosError(poll.status)
    if (popup.closed) {
      closedFor += 2000
      if (closedFor >= 6000) throw new CosmosError("cancelled")
    }
  }
  try {
    popup.close()
  } catch {
    // Already closed by the provider's callback.
  }
  return cosmos<ClaimAnswer>("/v1/wallet/auth/oauth/claim", { body: { state, codeVerifier: verifier } })
}

/** Send a six-digit code to an e-mail address. */
export async function startEmail(email: string): Promise<{ claimToken: string }> {
  const answer = await cosmos<{ claimToken?: string; status?: string }>("/v1/wallet/auth/email/start", {
    body: { email: email.trim() },
  })
  if (!answer.claimToken) throw new CosmosError(answer.status || "email_start_failed")
  return { claimToken: answer.claimToken }
}

/** Check the six-digit code. */
export function verifyEmailCode(claimToken: string, code: string): Promise<ClaimAnswer> {
  return cosmos<ClaimAnswer>("/v1/wallet/auth/email/verify", { body: { claimToken, code: code.trim() } })
}

/**
 * Give this person a wallet on this device and link it to their account.
 *
 * A new account gets a new key. An existing account gets the key this
 * browser already holds for that e-mail; if it holds none, the wallet is on
 * another device, and that is said plainly rather than silently creating a
 * second one.
 */
export async function finishWithWallet(ready: Ready): Promise<SignedIn> {
  const email = ready.identity.email.trim().toLowerCase()
  let wallet = findLocalWallet(email)
  if (!wallet) {
    if (ready.account === "existing") throw new CosmosError("wallet_on_other_device")
    wallet = await createLocalWallet(email)
  }

  const signedAt = new Date().toISOString()
  // The fixed message, line by line, joined with LF and no trailing newline.
  // No `chain:` line: that one is only for networks other than Stellar.
  const message = [
    "Cosmos Pay Wallet sign-in",
    `app: ${APP_ID}`,
    `email: ${email}`,
    `account: ${wallet.address}`,
    `at: ${signedAt}`,
  ].join("\n")
  const signature = await signRawWithAddress(wallet.address, message)

  const done = await cosmos<{ status: string; identityToken?: string; account?: string }>("/v1/wallet/auth/finish", {
    headers: { "X-Wallet-Session": ready.sessionToken },
    body: {
      address: wallet.address,
      signedAt,
      signature,
      network: STELLAR_NETWORK === "PUBLIC" ? "public" : "testnet",
    },
  })
  if (done.status !== "ready" || !done.identityToken) throw new CosmosError(done.status || "finish_failed")

  return { address: wallet.address, identity: ready.identity, identityToken: done.identityToken, account: ready.account }
}

/**
 * On testnet, a brand-new account does not exist until it holds lumens.
 * Friendbot funds it for free. Failures are ignored: the account can still
 * sign in, and /get-started explains how to fund it by hand.
 */
export async function fundOnTestnet(address: string): Promise<void> {
  if (STELLAR_NETWORK === "PUBLIC") return
  try {
    await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`)
  } catch {
    // Not fatal.
  }
}

/** What a person reads when something went wrong, by code. */
export function describeCosmosError(err: unknown, lang: "es" | "en"): string {
  const code = err instanceof CosmosError ? err.code : "unknown"
  const es: Record<string, string> = {
    cancelled: "Cerraste la ventana antes de terminar. Probá de nuevo.",
    denied: "No se dio permiso en la ventana de inicio de sesión.",
    email_unverified: "Ese proveedor no confirmó tu correo. Probá con el código por correo.",
    expired: "El inicio de sesión tardó demasiado y venció. Probá de nuevo.",
    wallet_on_other_device:
      "Tu cuenta ya tiene una billetera, guardada en otro navegador o dispositivo. Por ahora entrá desde ahí.",
    wallet_app_origin_not_allowed: "Este sitio todavía no está autorizado en CosmosPay.",
    wallet_app_unavailable: "El inicio de sesión con CosmosPay no está disponible ahora.",
    wallet_login_code_cooldown: "Esperá un minuto antes de pedir otro código.",
    not_configured: "El inicio de sesión social todavía no está configurado.",
    popup_blocked: "El navegador bloqueó la ventana. Permití las ventanas emergentes y probá de nuevo.",
    session_failed:
      "Tu cuenta y tu billetera de prueba quedaron listas, pero no pudimos abrir tu sesión en Brújula: el servidor no respondió. Probá de nuevo en un rato.",
  }
  const en: Record<string, string> = {
    cancelled: "You closed the window before finishing. Try again.",
    denied: "Permission was not granted in the sign-in window.",
    email_unverified: "That provider did not confirm your e-mail. Try the e-mailed code.",
    expired: "Signing in took too long and expired. Try again.",
    wallet_on_other_device:
      "Your account already has a wallet, kept on another browser or device. For now, sign in from there.",
    wallet_app_origin_not_allowed: "This site is not authorised in CosmosPay yet.",
    wallet_app_unavailable: "Signing in with CosmosPay is not available right now.",
    wallet_login_code_cooldown: "Wait a minute before asking for another code.",
    not_configured: "Social sign-in is not set up yet.",
    popup_blocked: "The browser blocked the window. Allow pop-ups and try again.",
    session_failed:
      "Your account and test wallet are ready, but we could not open your Brújula session: the server did not answer. Try again in a while.",
  }
  const table = lang === "en" ? en : es
  return table[code] ?? (lang === "en" ? `Could not sign in (${code}).` : `No se pudo entrar (${code}).`)
}
