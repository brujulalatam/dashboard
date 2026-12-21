// @vitest-environment node

/**
 * The theme reaches the first byte: the layout reads the cookie the switch
 * writes and puts the choice on <html>, so a dark page never flashes light.
 */

import LoginPage from "@/pages/login.astro"
import { THEME_COOKIE } from "@/lib/theme"
import { astroContainer, dashboardRequest } from "@/test/astro-container"

async function html(cookies: Record<string, string> = {}): Promise<string> {
  const container = await astroContainer()
  const response = await container.renderToResponse(LoginPage as never, {
    request: dashboardRequest("/login", { cookies }),
    partial: false,
  })
  return response.text()
}

function htmlTag(page: string): string {
  return page.match(/<html[^>]*>/)?.[0] ?? ""
}

describe("the theme on <html>", () => {
  test.each(["dark", "light"])("a %s choice is rendered by the server", async (theme) => {
    expect(htmlTag(await html({ [THEME_COOKIE]: theme }))).toContain(`data-theme="${theme}"`)
  })

  test("system, or anything else, leaves it to the stylesheet", async () => {
    expect(htmlTag(await html())).not.toContain("data-theme")
    expect(htmlTag(await html({ [THEME_COOKIE]: "system" }))).not.toContain("data-theme")
    expect(htmlTag(await html({ [THEME_COOKIE]: "<script>" }))).not.toContain("data-theme")
  })
})
