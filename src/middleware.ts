/**
 * Two jobs on every request: the convenience redirect, and the security
 * headers.
 *
 * The redirect answers one question — "is there a session cookie at all?" —
 * and does not verify it. That is deliberate: a redirect is **not** a
 * security boundary, and anyone can skip it by calling the API directly. The
 * real checks live where the cost is: each protected page verifies the
 * signature before rendering (`@/lib/app-session`), and the API verifies the
 * token before spending money. This exists so a signed-out visitor sees a
 * sign-in page instead of a screen that cannot load.
 *
 * What it buys is the one thing a page cannot do as cheaply: it knows which
 * URL was asked for, so it can carry it in `?volver=` and put the person back
 * where they were going.
 *
 * Before both, a page load renews the session when its access token is gone
 * or about to end (`@/lib/session-renewal`), so moving between screens never
 * signs anyone out while the session's refresh token lives.
 */

import { realAgents,testnetPreview } from "@/lib/local-demo"
import { defineMiddleware } from "astro:middleware"
import { MARKETPLACE_URL, MCP_META_URL } from "@/lib/env"
import { SESSION_COOKIE } from "@/lib/session"
import { isPageLoad, renewSession } from "@/lib/session-renewal"
import { HORIZON_URL } from "@/lib/stellar-env"
import { MAINNET } from "@/lib/mainnet/config"

/**
 * Only the application's own screens.
 *
 * `/login`, `/register` and `/entrar` stay open, and that is what keeps this
 * from eating its own exit: a visitor with no session sent to a sign-in page
 * that is itself behind the wall would loop forever. The same goes for
 * `/api` — the routes that *create* the session cannot require one.
 *
 * `/agentes` is open too, on purpose: the catalogue is public (issue #2). The
 * landing says browsing is free, so the wall goes up at the screens that
 * spend money, not at the list of what there is to buy. The screens that run
 * agents (`/pm`, `/hire`, `/debate`, `/deploy`, `/knowledge`) and `/code-review`
 * ask for GitHub first, not for a wallet: `@/lib/access-gate`.
 */
export const PROTECTED_PREFIXES = [
  "/escrows",
] as const

export function isProtected(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((base) => pathname === base || pathname.startsWith(`${base}/`))
}

/** Where to send a visitor with no session; only a path, never a URL. */
export function loginRedirect(url: URL): string {
  const target = new URLSearchParams({ volver: `${url.pathname}${url.search}` })
  return `/login?${target.toString()}`
}

function origin(value: string): string {
  try {
    return new URL(value).origin
  } catch {
    return ""
  }
}

/**
 * The same policy the Next app sent, plus GitHub's avatar host for the code
 * review screens. Social sign-in (`@/lib/cosmos-auth`) talks to Cosmos Pay
 * from the browser, and a new test-network wallet is funded through
 * Friendbot.
 */
function contentSecurityPolicy(): string {
  const cosmos = origin(import.meta.env.PUBLIC_COSMOS_API?.trim() || "https://api.cosmospay.lat/cosmos-api")
  // The mainnet screen (/mainnet) reads and sends through a mainnet Soroban RPC.
  const connect = ["'self'", "https://soroban-testnet.stellar.org", MCP_META_URL, MARKETPLACE_URL, HORIZON_URL, cosmos, "https://friendbot.stellar.org", origin(MAINNET.rpcUrl)]
  return [
    "default-src 'self'",
    `connect-src ${connect.filter(Boolean).join(" ")}`,
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: https://stellar.creit.tech https://uni.onekey-asset.com https://avatars.githubusercontent.com",
    "media-src 'self' data: blob:",
    "form-action 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join("; ")
}

export const onRequest = defineMiddleware(async (context, next) => {
  if (isPageLoad(context.request, context.url.pathname)) await renewSession(context.cookies)
  if(testnetPreview && !(realAgents && context.url.pathname.startsWith("/api/agents-bridge/")) && !["/agentes","/explore","/hire","/escrows","/verify","/dashboard","/api/testnet-example"].includes(context.url.pathname))return context.redirect("/dashboard",307)
  if (!testnetPreview && isProtected(context.url.pathname) && !context.cookies.get(SESSION_COOKIE)?.value) {
    return context.redirect(loginRedirect(context.url), 307)
  }

  const response = await next()
  // Redirects built with `Response.redirect` have immutable headers.
  try {
    response.headers.set("Content-Security-Policy", contentSecurityPolicy())
    response.headers.set("X-Content-Type-Options", "nosniff")
    response.headers.set("X-Frame-Options", "DENY")
    response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin")
  } catch {
    // Nothing to render in a redirect, so nothing for the headers to protect.
  }
  return response
})
