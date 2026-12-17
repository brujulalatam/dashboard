/**
 * Metadata is what shows up in the browser tab, when someone shares the link
 * and when search engines index the page. The production bug guarded against
 * here is the chrome saying "mcp-meta", a name that means nothing to people.
 *
 * Ported from the Next app's layout test. The social preview image moved to
 * the landing with the marketing pages, so the card is "summary" here.
 */

import { PUBLIC_PAGES, SITE_METADATA, TITLE_TEMPLATE, absolute, pageTitle } from "@/lib/seo"

describe("site metadata", () => {
  test("the title is Brújula (with the accent)", () => {
    expect(SITE_METADATA.title.default).toMatch(/Brújula/)
  })

  test("pages use the '%s · Brújula' template", () => {
    expect(TITLE_TEMPLATE).toMatch(/%s/)
    expect(TITLE_TEMPLATE).toMatch(/Brújula/)
    expect(pageTitle("Entrar")).toBe("Entrar · Brújula")
  })

  test("the description speaks plainly about agents and payment", () => {
    expect(SITE_METADATA.description.toLowerCase()).toMatch(/agentes|pago/)
  })

  test("canonical links point at the dashboard's own address", () => {
    expect(SITE_METADATA.metadataBase).toMatch(/^https?:\/\//)
    expect(absolute("/agentes")).toBe(`${SITE_METADATA.metadataBase}/agentes`)
  })

  test("OpenGraph and Twitter blocks exist", () => {
    expect(SITE_METADATA.openGraph.siteName).toMatch(/Brújula/)
    expect(SITE_METADATA.twitter.card).toBe("summary")
  })

  test("robots allow indexing of the public screens", () => {
    expect(SITE_METADATA.robots).toEqual({ index: true, follow: true })
    expect(PUBLIC_PAGES.map((page) => page.path)).toContain("/agentes")
  })

  test("no leftover 'mcp-meta' branding", () => {
    expect(JSON.stringify(SITE_METADATA)).not.toMatch(/mcp-meta/i)
  })
})
