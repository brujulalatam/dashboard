import { LANG_COOKIE, langCookieDomain, langCookieWrites, normaliseLang } from "@/lib/i18n/lang"

describe("the language cookie shared with the landing", () => {
  test("is shared on the landing's domain from the app's subdomain", () => {
    expect(langCookieDomain("app.agentbrujula.com", "https://agentbrujula.com")).toBe("agentbrujula.com")
    expect(langCookieDomain("agentbrujula.com", "https://www.agentbrujula.com")).toBe("agentbrujula.com")
  })

  test("stays on the page's own host elsewhere", () => {
    expect(langCookieDomain("localhost", "https://agentbrujula.com")).toBeNull()
    expect(langCookieDomain("evilagentbrujula.com", "https://agentbrujula.com")).toBeNull()
    expect(langCookieDomain("localhost", "http://localhost:4321")).toBeNull()
  })

  test("a switch expires the host-only cookie, then writes the shared one", () => {
    expect(langCookieWrites("en", "agentbrujula.com")).toEqual([
      `${LANG_COOKIE}=; path=/; max-age=0; SameSite=Lax`,
      `${LANG_COOKIE}=en; path=/; max-age=31536000; SameSite=Lax; domain=agentbrujula.com`,
    ])
    expect(langCookieWrites("es", null)).toEqual([`${LANG_COOKIE}=es; path=/; max-age=31536000; SameSite=Lax`])
  })

  test("reads the landing's values and falls back to Spanish", () => {
    expect(normaliseLang("en")).toBe("en")
    expect(normaliseLang("es")).toBe("es")
    expect(normaliseLang("fr")).toBe("es")
  })
})
