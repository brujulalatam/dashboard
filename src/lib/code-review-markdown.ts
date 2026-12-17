/**
 * The small part of Markdown the review model writes, rendered safely.
 *
 * Ported from Lyzard (`src/web/html.ts`, `src/core/text.ts`): paragraphs,
 * lists, `code`, **bold** and fenced code, built from text that is escaped
 * first, so model output can never add tags, attributes or links of its own.
 * Credentials it quotes are redacted before anything else happens.
 */

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char)
}

/** Well-known credential formats. Model output quoting one of them is redacted before anyone sees it. */
const SECRET_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  // An unterminated block: the marker and the lines after it that can only belong to a key.
  /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:(?:[ \t"'`+,;A-Za-z0-9/=]|\\n)*(?=\r?\n|$)(?:\r?\n(?:[ \t]*(?:Comment|[A-Z][A-Za-z]*-[A-Z][A-Za-z]*):[^\r\n]*|(?:[ \t"'`+,;A-Za-z0-9/=]|\\n)*)(?=\r?\n|$))*)?/g,
  /\bsk-ant-[A-Za-z0-9_-]{16,}/g,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{40,}\b/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bS[A-Z2-7]{55}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
]

export function redactSecrets(text: string): string {
  return SECRET_PATTERNS.reduce((result, pattern) => result.replace(pattern, "[redacted]"), text)
}

/** `code` spans and **bold**, on text that is escaped first. */
function inline(text: string): string {
  return text
    .split(/(`[^`\n]+`)/g)
    .map((part) => {
      if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) return `<code>${escapeHtml(part.slice(1, -1))}</code>`
      return escapeHtml(part).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    })
    .join("")
}

/** Block Markdown to HTML. The result is safe to set as inner HTML. */
export function markdown(source: string): string {
  const lines = redactSecrets(source).replace(/\r\n/g, "\n").split("\n")
  const blocks: string[] = []
  const bullet = /^\s*[-*]\s+/
  const numbered = /^\s*\d+[.)]\s+/
  const fence = (line: string) => line.trimStart().startsWith("```")
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (line.trim() === "") {
      index += 1
      continue
    }
    if (fence(line)) {
      const code: string[] = []
      index += 1
      while (index < lines.length && !fence(lines[index])) code.push(lines[index++])
      index += 1
      blocks.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`)
      continue
    }
    const list = bullet.test(line) ? bullet : numbered.test(line) ? numbered : null
    if (list) {
      const items: string[] = []
      while (index < lines.length && list.test(lines[index])) items.push(`<li>${inline(lines[index++].replace(list, ""))}</li>`)
      const tag = list === bullet ? "ul" : "ol"
      blocks.push(`<${tag}>${items.join("")}</${tag}>`)
      continue
    }
    const paragraph: string[] = []
    while (
      index < lines.length &&
      lines[index].trim() !== "" &&
      !bullet.test(lines[index]) &&
      !numbered.test(lines[index]) &&
      !fence(lines[index])
    ) {
      paragraph.push(lines[index++].trim())
    }
    blocks.push(`<p>${inline(paragraph.join(" "))}</p>`)
  }
  return blocks.join("\n")
}

/** One line of model text: inline Markdown only, no blocks. */
export function inlineMarkdown(source: string): string {
  return inline(redactSecrets(source).replace(/\s*\n\s*/g, " "))
}
