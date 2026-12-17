import { inlineMarkdown, markdown, redactSecrets } from "@/lib/code-review-markdown"

describe("code review markdown", () => {
  test("escapes HTML before formatting", () => {
    const html = markdown("Hello <script>alert(1)</script> **bold**")
    expect(html).not.toContain("<script>")
    expect(html).toContain("&lt;script&gt;")
    expect(html).toContain("<strong>bold</strong>")
  })

  test("renders code spans and lists", () => {
    const html = markdown("Use `x`\n\n- one\n- two")
    expect(html).toContain("<code>x</code>")
    expect(html).toMatch(/<li>one<\/li>/)
  })

  test("inline markdown has no block elements", () => {
    expect(inlineMarkdown("a **b**")).not.toMatch(/<p>|<ul>/)
  })

  test("secrets are redacted before they are shown", () => {
    const text = redactSecrets("key ghp_" + "a".repeat(36))
    expect(text).not.toContain("ghp_" + "a".repeat(36))
  })
})
