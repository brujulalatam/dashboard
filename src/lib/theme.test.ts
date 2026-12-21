import { THEME_COOKIE, applyTheme, normaliseTheme, themeAttribute, themeCookieWrite } from "@/lib/theme"

afterEach(() => {
  document.documentElement.removeAttribute("data-theme")
  document.cookie = `${THEME_COOKIE}=; path=/; max-age=0`
})

describe("the theme choice", () => {
  test("anything that is not light or dark follows the system", () => {
    expect(normaliseTheme("dark")).toBe("dark")
    expect(normaliseTheme("light")).toBe("light")
    expect(normaliseTheme("system")).toBe("system")
    expect(normaliseTheme("purple")).toBe("system")
    expect(normaliseTheme(undefined)).toBe("system")
  })

  test("system sets no attribute; the stylesheet follows the operating system", () => {
    expect(themeAttribute("dark")).toBe("dark")
    expect(themeAttribute("light")).toBe("light")
    expect(themeAttribute("system")).toBeUndefined()
  })

  test("the cookie lasts a year on the whole host", () => {
    expect(themeCookieWrite("dark")).toBe(`${THEME_COOKIE}=dark; path=/; max-age=31536000; SameSite=Lax`)
  })

  test("applying a choice changes the open page and remembers it", () => {
    applyTheme("dark")
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark")
    expect(document.cookie).toContain(`${THEME_COOKIE}=dark`)
    applyTheme("system")
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false)
    expect(document.cookie).toContain(`${THEME_COOKIE}=system`)
  })
})
