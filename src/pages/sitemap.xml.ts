import type { APIRoute } from "astro"
import { PUBLIC_PAGES, absolute } from "@/lib/seo"

/** /sitemap.xml — this host's public screens; the marketing pages have the landing's. */
export const GET: APIRoute = () => {
  const now = new Date().toISOString()
  const urls = PUBLIC_PAGES.map(
    ({ path, priority, changeFrequency }) =>
      `  <url><loc>${absolute(path)}</loc><lastmod>${now}</lastmod><changefreq>${changeFrequency}</changefreq><priority>${priority.toFixed(1)}</priority></url>`,
  )
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8" } })
}
