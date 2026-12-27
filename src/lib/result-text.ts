/** An agent's answer, cleaned for reading. */

/**
 * Strip machine-named labels from the LLM's rendered markdown. The agent
 * occasionally outputs headings like "## Hebbian Knowledge Graph" because
 * the upstream prompt references the memory store by its engineering name.
 * General users do not know what Hebbian is, so we rewrite those mentions
 * to plain English. The semantic chip ABOVE the result explains the
 * benefit; this helper just cleans up the body.
 *
 * Exported for direct unit testing — no React or DOM needed.
 */
export function humaniseResultMarkdown(md: string): string {
  if (!md) return "";

  let out = md;

  // 1. Headings of any level: # / ## / ### / etc. (with optional bold/italic).
  out = out.replace(
    /^(#{1,6}\s+)\*{0,2}\s*Hebbian\s+Knowledge\s+Graph\*{0,2}\s*:?$/gim,
    "$1What we already knew",
  );

  // 2. Bold-or-italic-prefixed inline label that the LLM sometimes uses as a
  //    section header instead of a real markdown heading.
  out = out.replace(
    /\*{1,2}\s*Hebbian\s+Knowledge\s+Graph\s*\*{1,2}\s*:?/gi,
    "**What we already knew:**",
  );

  // 3. Any other Hebbian mentions get rewritten to "memory" so the body
  //    text reads cleanly to a non-technical audience.
  out = out.replace(/\bHebbian\b/g, "memory");

  return out;
}
