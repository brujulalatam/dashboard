/**
 * The code review session on this server: the cookie, the CSRF token, the
 * origin check, the return path and the notices. Server only.
 *
 * The session itself belongs to the backend (Contract B): after GitHub signs
 * someone in, the API hands this server a token, and the token is kept in an
 * httpOnly cookie that page scripts cannot read. Every state-changing action
 * is a form POST carrying a CSRF token derived from that same session token,
 * so a token minted for one session is useless in another, and the request
 * must also come from this origin.
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import type { AstroCookies } from "astro"
import { CodeReviewApiError, createCodeReviewApi, type CodeReviewApi } from "@/lib/code-review-api"
import { APP_URL } from "@/lib/env"
import { apiInternalUrl, codeReviewSecret, isProduction } from "@/lib/server-env"

export const CODE_REVIEW_COOKIE = "brujula_code_review"

/**
 * The sign-in nonce: binds a GitHub sign-in to the browser that started it
 * (no login CSRF). Set by /code-review/auth/start, read and cleared by
 * /code-review/auth/complete, and seen by no other path.
 */
export const NONCE_COOKIE = "brujula_cr_nonce"
const NONCE_PATH = "/code-review/auth"
const NONCE_MAX_AGE = 600

/** 32 random bytes, base64url. */
export function newNonce(): string {
  return randomBytes(32).toString("base64url")
}

export function storeNonce(cookies: AstroCookies, nonce: string): void {
  cookies.set(NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: NONCE_PATH,
    maxAge: NONCE_MAX_AGE,
  })
}

/** The nonce of this browser's sign-in, removed in the same step: it is good for one try. */
export function takeNonce(cookies: AstroCookies): string | null {
  const nonce = cookies.get(NONCE_COOKIE)?.value || null
  cookies.set(NONCE_COOKIE, "", {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: NONCE_PATH,
    maxAge: 0,
  })
  return nonce && /^[A-Za-z0-9_-]{43}$/.test(nonce) ? nonce : null
}

/** Largest action form accepted; the real ones are a few dozen bytes. */
export const MAX_FORM_BYTES = 8 * 1024

/** The session token from the cookie, if any. */
export function readToken(cookies: AstroCookies): string | null {
  return cookies.get(CODE_REVIEW_COOKIE)?.value || null
}

/** Keep the token until the API says it expires. */
export function storeToken(cookies: AstroCookies, token: string, expiresAt: Date): void {
  cookies.set(CODE_REVIEW_COOKIE, token, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  })
}

export function clearToken(cookies: AstroCookies): void {
  cookies.set(CODE_REVIEW_COOKIE, "", {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  })
}

/** The API client for this request, signed with the cookie's token. */
export function apiFor(token: string | null, fetcher?: typeof fetch): CodeReviewApi {
  return createCodeReviewApi({ baseUrl: apiInternalUrl(), token, fetch: fetcher })
}

/**
 * The CSRF token of a session: an HMAC of the session token's hash. Null when
 * the server has no key (then no action can be verified, and none is shown).
 */
export function csrfToken(sessionToken: string, secret: string | null = codeReviewSecret()): string | null {
  if (!secret) return null
  const subject = createHash("sha256").update(sessionToken, "utf8").digest("base64url")
  return createHmac("sha256", secret).update(`brujula:code-review:csrf:${subject}`).digest("base64url")
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

export function verifyCsrf(
  sessionToken: string,
  given: string | null | undefined,
  secret: string | null = codeReviewSecret(),
): boolean {
  const expected = csrfToken(sessionToken, secret)
  return !!expected && typeof given === "string" && safeEqual(expected, given)
}

/**
 * Did this request come from one of our own pages?
 *
 * `Sec-Fetch-Site` when the browser sends it, else `Origin`, else `Referer`.
 * Accepted origins are the request's own (Astro resolves it behind the
 * proxy) and the configured public address. Astro's `checkOrigin` runs the
 * same idea before any page; this is the second lock, on the actions only.
 */
export function isSameOrigin(request: Request, url: URL): boolean {
  const allowed = new Set([url.origin, new URL(APP_URL).origin])
  const site = request.headers.get("sec-fetch-site")
  if (site) return site === "same-origin"
  const origin = request.headers.get("origin")
  if (origin && origin !== "null") return allowed.has(origin)
  const referer = request.headers.get("referer")
  if (!referer) return false
  try {
    return allowed.has(new URL(referer).origin)
  } catch {
    return false
  }
}

function hasUnsafeChars(text: string): boolean {
  for (const char of text) {
    const code = char.charCodeAt(0)
    if (char === "\\" || code <= 0x1f || code === 0x7f) return true
  }
  return false
}

/**
 * Only local paths, with Lyzard's rules: `//evil.example` and
 * `/\evil.example` would leave the site, and the check runs on the
 * normalized path too, because dot segments collapse into a
 * protocol-relative URL (`/.//evil.example`, `/a/..//evil.example`).
 */
export function safeReturnTo(path: string | null | undefined, fallback = "/code-review"): string {
  if (!path || path.length > 300 || !path.startsWith("/") || hasUnsafeChars(path)) return fallback
  let resolved: URL
  try {
    resolved = new URL(path, "http://dashboard.invalid")
  } catch {
    return fallback
  }
  if (resolved.origin !== "http://dashboard.invalid") return fallback
  const local = `${resolved.pathname}${resolved.search}${resolved.hash}`
  if (!local.startsWith("/") || local.startsWith("//") || hasUnsafeChars(local)) return fallback
  return local
}

/**
 * Notices shown after an action or a failure. The URL carries the key,
 * never free text, and only these keys are shown.
 */
export const NOTICES = [
  "review-started",
  "fix-started",
  "nothing-to-fix",
  "fix-unavailable",
  "project-running",
  "no-write",
  "signed-out",
  "sign-in-failed",
  "session-ended",
  "not-found",
  "rate-limited",
  "invalid-branch",
  "forbidden",
  "github-unavailable",
  "not-configured",
  "server-error",
] as const

export type Notice = (typeof NOTICES)[number]

/** Notices that report a problem rather than a result. */
export const WARNING_NOTICES: ReadonlySet<Notice> = new Set<Notice>([
  "no-write",
  "fix-unavailable",
  "sign-in-failed",
  "session-ended",
  "not-found",
  "rate-limited",
  "invalid-branch",
  "forbidden",
  "github-unavailable",
  "not-configured",
  "server-error",
])

export function parseNotice(value: string | null | undefined): Notice | null {
  return value && (NOTICES as readonly string[]).includes(value) ? (value as Notice) : null
}

/** The notice for an API failure, from its status and `{ error }` code. */
export function noticeForError(status: number, code: string): Notice {
  if (status === 401 || code === "unauthorized") return "session-ended"
  if (code === "no-write") return "no-write"
  if (status === 404 || code === "not-found") return "not-found"
  if (status === 429 || code === "rate-limited") return "rate-limited"
  if (code === "invalid-branch" || code === "unknown-branch" || code === "bad-branch") return "invalid-branch"
  if (status === 403) return "no-write"
  if (status === 502 || code === "github-unavailable") return "github-unavailable"
  if (status === 503 || code === "not-configured") return "not-configured"
  return "server-error"
}

/**
 * The notice to show above a page that could not load, when the failure has
 * something specific to say (the load error block covers the rest).
 */
export function loadErrorNotice(error: unknown): Notice | null {
  if (!(error instanceof CodeReviewApiError)) return null
  const notice = noticeForError(error.status, error.code)
  return notice === "github-unavailable" || notice === "not-configured" || notice === "rate-limited" ? notice : null
}

/** A local path with a notice in its query. */
export function withNotice(path: string, notice: Notice): string {
  const [base, query = ""] = path.split("?", 2)
  const params = new URLSearchParams(query)
  params.set("notice", notice)
  return `${base}?${params.toString()}`
}

/** `/code-review/<owner>/<repo>`, encoded. */
export function repoPath(owner: string, repo: string): string {
  return `/code-review/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
}

/**
 * "Sign in with GitHub": always this site's start route, which sets the
 * nonce before it sends the browser to the API.
 */
export function signInUrl(returnTo: string): string {
  const params = new URLSearchParams({ returnTo: safeReturnTo(returnTo) })
  return `/code-review/auth/start?${params.toString()}`
}

/** The GitHub sign-in on the API, coming back to `returnTo` on this site, bound to `nonce`. */
export function apiSignInUrl(apiUrl: string, returnTo: string, nonce: string): string {
  const params = new URLSearchParams({ returnTo: safeReturnTo(returnTo), nonce })
  return `${apiUrl.replace(/\/+$/, "")}/v1/code-review/auth/github?${params.toString()}`
}

/** GitHub owner and repository names, as GitHub allows them (Lyzard's route rules). */
export const OWNER_PATTERN = /^[A-Za-z0-9-]{1,39}$/
export const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/

/** The owner and repository of a route, or null when they cannot be GitHub names. */
export function repoParams(params: { owner?: string; repo?: string }): { owner: string; repo: string } | null {
  const { owner, repo } = params
  if (!owner || !repo || !OWNER_PATTERN.test(owner) || !REPO_PATTERN.test(repo)) return null
  return { owner, repo }
}

/**
 * The body of an action form, or null when it is not a small urlencoded form
 * (the only kind our pages send).
 */
export async function readActionForm(request: Request): Promise<URLSearchParams | null> {
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase()
  if (type !== "application/x-www-form-urlencoded") return null
  const declared = Number(request.headers.get("content-length") ?? "0")
  if (declared > MAX_FORM_BYTES) return null
  const text = await request.text()
  if (text.length > MAX_FORM_BYTES) return null
  return new URLSearchParams(text)
}

/**
 * Checks shared by every action: a session, a same-origin request and a
 * valid CSRF token. Returns the session token and the form, or the notice to
 * go back with.
 */
export async function verifyAction(
  context: { request: Request; url: URL; cookies: AstroCookies },
): Promise<{ ok: true; token: string; form: URLSearchParams } | { ok: false; notice: Notice }> {
  const token = readToken(context.cookies)
  if (!token) return { ok: false, notice: "session-ended" }
  const form = await readActionForm(context.request)
  if (!form || !isSameOrigin(context.request, context.url) || !verifyCsrf(token, form.get("_csrf"))) {
    return { ok: false, notice: "forbidden" }
  }
  return { ok: true, token, form }
}

/**
 * Where an action goes after the API refused it. A dead session is dropped
 * and sends the person to sign in; a repository they cannot see goes back
 * to the list; anything else returns to `back` with its notice.
 */
export function actionFailureTarget(error: unknown, back: string, cookies: AstroCookies): string {
  if (!(error instanceof CodeReviewApiError)) return withNotice(back, "server-error")
  const notice = noticeForError(error.status, error.code)
  if (notice === "session-ended") {
    clearToken(cookies)
    return withNotice("/code-review", "session-ended")
  }
  if (notice === "not-found") return withNotice("/code-review", "not-found")
  return withNotice(back, notice)
}
