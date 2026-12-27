/**
 * This server's own JSON routes: they answer in the API's form, and most of
 * them pass a request on to the API with a session the page cannot read (it
 * is in an httpOnly cookie). Server only.
 */

import { API_PATH, callInit, type Answer, type Call } from "@/lib/api-answer"
import { apiInternalUrl } from "@/lib/server-env"

const NO_STORE = { "Cache-Control": "no-store" }

const answer = (body: Answer) => Response.json(body, { status: body.status, headers: NO_STORE })

export const answered = (data: unknown, message = "OK"): Response => answer({ status: 200, message, code: "ok", data })

export const refused = (status: number, code: string, message: string, data: unknown = null): Response =>
  answer({ status, message, code, data })

export const crossSite = (): Response => refused(403, "cross_site_request", "Only the pages of this site can ask for this")

/** The address of a resource, for calls from this server. */
export const internalApi = (path: string): string => `${apiInternalUrl()}${API_PATH}${path}`

/** Ask the API as whoever holds `token`, and hand its answer over as it is. */
export async function forward(path: string, token: string, timeoutMs: number, call: Omit<Call, "signal" | "headers"> = {}): Promise<Response> {
  const init = callInit({ ...call, headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(timeoutMs) })
  const upstream = await fetch(internalApi(path), init).catch((error: unknown) => error)
  if (!(upstream instanceof Response)) {
    const late = upstream instanceof Error && upstream.name === "TimeoutError"
    return late
      ? refused(504, "unreachable", `The API did not answer in ${Math.round(timeoutMs / 1000)} seconds`)
      : refused(502, "unreachable", "The API did not answer")
  }
  const headers = new Headers({ ...NO_STORE, "Content-Type": upstream.headers.get("content-type") ?? "application/json" })
  const retryAfter = upstream.headers.get("retry-after")
  if (retryAfter) headers.set("Retry-After", retryAfter)
  return new Response(await upstream.text(), { status: upstream.status, headers })
}

/** The body of a request, or undefined when it is not JSON. */
export const bodyOf = (request: Request): Promise<unknown> => request.json().catch(() => undefined)

export const notJson = (): Response => refused(400, "invalid_json", "The body is not valid JSON")
