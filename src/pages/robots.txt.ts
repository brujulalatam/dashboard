import type { APIRoute } from "astro"
import { absolute } from "@/lib/seo"

/**
 * /robots.txt — the public screens are open; the screens behind a sign-in
 * and the endpoints are not. They have nothing a search result could send
 * someone to.
 */
const DISALLOW = [
  "/api/",
  "/hire",
  "/pm",
  "/escrows",
  "/disputes",
  "/verify",
  "/explore",
  "/knowledge",
  "/debate",
  "/deploy",
  "/test/",
  "/code-review",
]

export const GET: APIRoute = () => {
  const body = [
    "User-agent: *",
    "Allow: /",
    ...DISALLOW.map((path) => `Disallow: ${path}`),
    "",
    `Sitemap: ${absolute("/sitemap.xml")}`,
    "",
  ].join("\n")
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } })
}
