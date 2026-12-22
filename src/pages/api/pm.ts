/**
 * The PM's door, same-origin.
 *
 * The plan itself is made by the API (`POST /api/pm`, Contract A): it checks
 * that the GitHub account is approved, rate-limits per person and adds
 * mcp-meta's key server-side.
 * None of that lives here any more. This route exists because the browser
 * cannot read its own session — the token is in an httpOnly cookie — so it
 * posts here and the server forwards the body with
 * `Authorization: Bearer <token>`, then relays the API's answer as it is
 * (status, body and `Retry-After`).
 *
 * The one check kept here is the cheapest: no cookie, no request to the API.
 */

import type { APIRoute } from "astro"
import { apiInternalUrl } from "@/lib/server-env"
import { isSameOrigin, readToken } from "@/lib/code-review-session"

/**
 * A plan is one long generation (about ninety seconds on a free model, with
 * one retry in the pod), and the API waits up to 300 s for it. Cutting this
 * short produces the worst failure mode: the work completes and the page
 * says it failed.
 */
const TIMEOUT_MS = 310_000

export const POST: APIRoute = async ({ request, url, cookies }) => {
  if (!isSameOrigin(request, url)) return Response.json({ error: "forbidden" }, { status: 403 })
  const token = readToken(cookies)
  if (!token) {
    return Response.json(
      { error: "entrá con GitHub para usar el PM", reason: "no_session" },
      { status: 401 },
    )
  }

  const body = await request.text()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const upstream = await fetch(`${apiInternalUrl()}/api/pm`, {
      method: "POST",
      headers: {
        "Content-Type": request.headers.get("content-type") ?? "application/json",
        Authorization: `Bearer ${token}`,
      },
      body,
      signal: controller.signal,
    })

    const headers = new Headers({
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
    })
    const retryAfter = upstream.headers.get("retry-after")
    if (retryAfter) headers.set("Retry-After", retryAfter)
    return new Response(await upstream.text(), { status: upstream.status, headers })
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError"
    return Response.json(
      {
        error: aborted
          ? `el agente tardó más de ${Math.round(TIMEOUT_MS / 1000)} segundos y se canceló la espera`
          : `no se pudo hablar con la API: ${error instanceof Error ? error.message : String(error)}`,
      },
      { status: aborted ? 504 : 502 },
    )
  } finally {
    clearTimeout(timer)
  }
}
