import type { APIRoute } from "astro"
import { realAgents } from "@/lib/local-demo"
import { destination } from "@/lib/agent-bridge"
const origin = "http://127.0.0.1:3012"
export const GET: APIRoute = async ({ request, url, params }) => {
  const post = request.method === "POST"
  if (
    !realAgents ||
    url.origin !== origin ||
    request.headers.get("host") !== "127.0.0.1:3012" ||
    request.headers.get("sec-fetch-site") !== "same-origin" ||
    (post &&
      (request.headers.get("origin") !== origin ||
        request.headers.get("content-type") !== "application/json"))
  )
    return new Response(null, { status: 403 })
  const path = "/" + params.path
  const target = destination(request.method, path, url.searchParams)
  if (!target) return new Response(null, { status: 404 })
  const headers = new Headers()
  if (post) headers.set("Content-Type", "application/json")
  if (path.endsWith("/zip") || path.endsWith("/execute") || path.endsWith("/build-create")) {
    const auth = request.headers.get("authorization")
    if (!auth?.startsWith("Bearer ")) return new Response(null, { status: 401 })
    headers.set("Authorization", auth)
  }
  if (Number(request.headers.get("content-length")) > 150000) return new Response(null, { status: 413 })
  try {
    const body = post ? await request.text() : undefined
    if (body && body.length > 150000) return new Response(null, { status: 413 })
    const res = await fetch(target, {
      method: request.method,
      headers,
      body,
      redirect: "error",
      signal: AbortSignal.timeout(path.endsWith("/execute") ? 360000 : 30000),
    })
    const mime = res.headers.get("content-type")?.split(";")[0]
    if (!res.ok || !mime || !["application/json", "application/zip", "text/event-stream"].includes(mime)) {
      await res.body?.cancel()
      return new Response(null, { status: res.ok ? 502 : res.status })
    }
    return new Response(res.body, {
      headers: { "Content-Type": mime, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    })
  } catch {
    return new Response(null, { status: 502 })
  }
}
export const POST = GET
