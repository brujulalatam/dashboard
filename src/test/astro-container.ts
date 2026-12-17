/**
 * Render pages and endpoints the way the server does, with Astro's container
 * API and the React renderer, so a test sees the real HTML and headers.
 */

import { experimental_AstroContainer as AstroContainer } from "astro/container"
import { getContainerRenderer } from "@astrojs/react/container-renderer"
import { loadRenderers } from "astro:container"

let container: AstroContainer | null = null

export async function astroContainer(): Promise<AstroContainer> {
  if (!container) {
    const renderers = await loadRenderers([getContainerRenderer()])
    container = await AstroContainer.create({ renderers })
  }
  return container
}

/** A request to the local dashboard, with cookies and form fields. */
export function dashboardRequest(
  path: string,
  { method = "GET", cookies = {}, form, headers = {} }: {
    method?: string
    cookies?: Record<string, string>
    form?: Record<string, string>
    headers?: Record<string, string>
  } = {},
): Request {
  const all = new Headers(headers)
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("; ")
  if (cookie) all.set("cookie", cookie)
  let body: string | undefined
  if (form) {
    body = new URLSearchParams(form).toString()
    all.set("content-type", "application/x-www-form-urlencoded")
  }
  return new Request(new URL(path, "http://localhost:3002"), { method, headers: all, body })
}

/**
 * The `Set-Cookie` values of a response, by cookie name. The container hands
 * back the cookies Astro attached to the response (the server writes them as
 * headers later), so they are read from there as well as from the headers.
 */
export function setCookies(response: Response): Record<string, string> {
  const out: Record<string, string> = {}
  const attached = Reflect.get(response, Symbol.for("astro.cookies")) as { headers(): Iterable<string> } | undefined
  const lines = [...response.headers.getSetCookie(), ...(attached ? attached.headers() : [])]
  for (const line of lines) {
    const [pair] = line.split(";")
    const index = pair.indexOf("=")
    out[pair.slice(0, index)] = line
  }
  return out
}
