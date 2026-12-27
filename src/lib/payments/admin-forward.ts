/**
 * The admin side of the payments API, same-origin. Server only.
 *
 * Deciding a dispute needs the GitHub session, which lives in an httpOnly
 * cookie: this server adds it as the Bearer and relays the API's answer as it
 * is. The API decides who is an admin.
 */

import type { APIContext } from "astro"
import { isSameOrigin, readToken } from "@/lib/code-review-session"
import { apiInternalUrl } from "@/lib/server-env"

const NO_STORE = { "Cache-Control": "no-store" }
/** Splitting a payment waits for two or three transactions on Stellar. */
const TIMEOUT_MS = 180_000

const refuse = (status: number, detail: string) => Response.json({ detail }, { status, headers: NO_STORE })

export async function forwardAdmin(
  { request, url, cookies }: Pick<APIContext, "request" | "url" | "cookies">,
  path: string,
): Promise<Response> {
  if (!isSameOrigin(request, url)) return refuse(403, "forbidden")
  const token = readToken(cookies)
  if (!token) return refuse(401, "Sign in with GitHub")
  const write = request.method === "POST"
  try {
    const upstream = await fetch(`${apiInternalUrl()}/api/payments${path}`, {
      method: request.method,
      headers: { Authorization: `Bearer ${token}`, ...(write && { "Content-Type": "application/json" }) },
      body: write ? await request.text() : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: { ...NO_STORE, "Content-Type": upstream.headers.get("content-type") ?? "application/json" },
    })
  } catch {
    return refuse(502, "The API did not answer")
  }
}
