// @vitest-environment node

/**
 * The locks on the code review actions: the CSRF token is bound to one
 * session, requests must come from this site, return paths stay local, and
 * only known notices are shown.
 */

import { CodeReviewApiError } from "@/lib/code-review-api"
import {
  csrfToken,
  isSameOrigin,
  noticeForError,
  parseNotice,
  readActionForm,
  repoParams,
  safeReturnTo,
  signInUrl,
  apiSignInUrl,
  newNonce,
  verifyCsrf,
  withNotice,
  actionFailureTarget,
  CODE_REVIEW_COOKIE,
} from "@/lib/code-review-session"
import type { AstroCookies } from "astro"

const SECRET = "x".repeat(40)

describe("csrfToken", () => {
  test("is stable for a session and different for another", () => {
    expect(csrfToken("session-a", SECRET)).toBe(csrfToken("session-a", SECRET))
    expect(csrfToken("session-a", SECRET)).not.toBe(csrfToken("session-b", SECRET))
  })

  test("verifies only the token of the same session", () => {
    const token = csrfToken("session-a", SECRET)
    expect(verifyCsrf("session-a", token, SECRET)).toBe(true)
    expect(verifyCsrf("session-b", token, SECRET)).toBe(false)
    expect(verifyCsrf("session-a", "", SECRET)).toBe(false)
    expect(verifyCsrf("session-a", null, SECRET)).toBe(false)
  })

  test("without a key there is no token and nothing verifies", () => {
    expect(csrfToken("session-a", null)).toBeNull()
    expect(verifyCsrf("session-a", "anything", null)).toBe(false)
  })
})

describe("isSameOrigin", () => {
  const url = new URL("http://localhost:3002/code-review/logout")
  const post = (headers: Record<string, string>) => new Request(url, { method: "POST", headers })

  test("trusts Sec-Fetch-Site first", () => {
    expect(isSameOrigin(post({ "sec-fetch-site": "same-origin" }), url)).toBe(true)
    expect(isSameOrigin(post({ "sec-fetch-site": "cross-site", origin: "http://localhost:3002" }), url)).toBe(false)
  })

  test("falls back to Origin, then Referer", () => {
    expect(isSameOrigin(post({ origin: "http://localhost:3002" }), url)).toBe(true)
    expect(isSameOrigin(post({ origin: "https://evil.example" }), url)).toBe(false)
    expect(isSameOrigin(post({ referer: "http://localhost:3002/code-review" }), url)).toBe(true)
    expect(isSameOrigin(post({ referer: "https://evil.example/x" }), url)).toBe(false)
    expect(isSameOrigin(post({}), url)).toBe(false)
  })
})

describe("safeReturnTo", () => {
  test("keeps local paths", () => {
    expect(safeReturnTo("/code-review/o/r?x=1")).toBe("/code-review/o/r?x=1")
  })

  test.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/.//evil.example",
    "/a/..//evil.example",
    "javascript:alert(1)",
    "/ok\nSet-Cookie: x",
    "",
  ])("refuses %j", (path) => {
    expect(safeReturnTo(path)).toBe("/code-review")
  })
})

describe("notices", () => {
  test("only known keys are read from the URL", () => {
    expect(parseNotice("signed-out")).toBe("signed-out")
    expect(parseNotice("<b>hi</b>")).toBeNull()
    expect(parseNotice(null)).toBeNull()
  })

  test("API failures map to notices", () => {
    expect(noticeForError(401, "unauthorized")).toBe("session-ended")
    expect(noticeForError(403, "no-write")).toBe("no-write")
    expect(noticeForError(403, "installation-not-approved")).toBe("installation-not-approved")
    expect(noticeForError(404, "not-found")).toBe("not-found")
    expect(noticeForError(429, "rate-limited")).toBe("rate-limited")
    expect(noticeForError(400, "invalid-branch")).toBe("invalid-branch")
    expect(noticeForError(400, "unknown-branch")).toBe("invalid-branch")
    expect(noticeForError(502, "github-unavailable")).toBe("github-unavailable")
    expect(noticeForError(503, "not-configured")).toBe("not-configured")
    expect(noticeForError(500, "server-error")).toBe("server-error")
    expect(noticeForError(0, "unreachable")).toBe("server-error")
  })

  test("withNotice keeps the existing query", () => {
    expect(withNotice("/code-review/o/r?tab=1", "review-started")).toBe("/code-review/o/r?tab=1&notice=review-started")
  })
})

describe("actionFailureTarget", () => {
  function cookies() {
    const set = vi.fn()
    return { jar: { set } as unknown as AstroCookies, set }
  }

  test("a dead session drops the cookie and goes to sign in", () => {
    const { jar, set } = cookies()
    expect(actionFailureTarget(new CodeReviewApiError(401, "unauthorized"), "/code-review/o/r", jar)).toBe(
      "/code-review?notice=session-ended",
    )
    expect(set).toHaveBeenCalledWith(CODE_REVIEW_COOKIE, "", expect.objectContaining({ maxAge: 0 }))
  })

  test("other refusals go back with their notice", () => {
    const { jar } = cookies()
    expect(actionFailureTarget(new CodeReviewApiError(403, "no-write"), "/code-review/o/r", jar)).toBe(
      "/code-review/o/r?notice=no-write",
    )
    expect(actionFailureTarget(new CodeReviewApiError(404, "not-found"), "/code-review/o/r", jar)).toBe(
      "/code-review?notice=not-found",
    )
    expect(actionFailureTarget(new Error("boom"), "/code-review/o/r", jar)).toBe("/code-review/o/r?notice=server-error")
  })
})

describe("route and form helpers", () => {
  test("repoParams accepts GitHub names only", () => {
    expect(repoParams({ owner: "brujulalatam", repo: "dash.board_1" })).toEqual({ owner: "brujulalatam", repo: "dash.board_1" })
    expect(repoParams({ owner: "a/b", repo: "c" })).toBeNull()
    expect(repoParams({ owner: "a", repo: "" })).toBeNull()
  })

  test("the sign-in link is this site's start route, never the API", () => {
    expect(signInUrl("/code-review/o/r")).toBe("/code-review/auth/start?returnTo=%2Fcode-review%2Fo%2Fr")
    expect(signInUrl("https://evil.example")).toBe("/code-review/auth/start?returnTo=%2Fcode-review")
  })

  test("the API sign-in carries the return path and the nonce", () => {
    expect(apiSignInUrl("https://api.example.test/", "/code-review/o/r", "abc")).toBe(
      "https://api.example.test/v1/code-review/auth/github?returnTo=%2Fcode-review%2Fo%2Fr&nonce=abc",
    )
  })

  test("a nonce is 32 random bytes, base64url", () => {
    const nonce = newNonce()
    expect(nonce).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(newNonce()).not.toBe(nonce)
  })

  test("readActionForm accepts small urlencoded forms only", async () => {
    const form = (body: string, type = "application/x-www-form-urlencoded") =>
      new Request("http://localhost/x", { method: "POST", headers: { "content-type": type }, body })

    expect((await readActionForm(form("_csrf=a&branch=main")))?.get("branch")).toBe("main")
    expect(await readActionForm(form("{}", "application/json"))).toBeNull()
    expect(await readActionForm(form(`a=${"x".repeat(9000)}`))).toBeNull()
  })
})
