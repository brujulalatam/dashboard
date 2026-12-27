/**
 * The return path after sign-in, checked. No Node APIs, so the sign-in screen
 * can use it in the browser.
 */

/**
 * Where to send someone back to after they sign in.
 *
 * The caller gets this from a query parameter, which means it comes from
 * whoever wrote the link — including a stranger. An unchecked value here is
 * the classic open redirect: `/login?returnTo=https://sitio-falso` turns our
 * sign-in page into a springboard that lends it our domain's credibility.
 *
 * So only same-origin paths survive, and "same-origin path" is narrower
 * than "starts with a slash":
 *
 *   `//evil.com`   is a protocol-relative URL — the browser reads it as
 *                  `https://evil.com`.
 *   `/\evil.com`   several browsers normalise the backslash to a slash and
 *                  treat it the same way.
 *   `https://…`    an absolute URL, ours or not.
 *
 * Anything that is not plainly one of our own paths falls back to `fallback`.
 */
export function safeReturnTo(value: string | undefined | null, fallback = "/agents"): string {
  if (!value) return fallback

  let decoded: string
  try {
    decoded = decodeURIComponent(value)
  } catch {
    // Malformed percent-encoding: not something we are going to navigate to.
    return fallback
  }

  const path = decoded.trim()
  if (!path.startsWith("/")) return fallback
  // Both of these are read as "another host" by at least one browser.
  if (path.startsWith("//") || path.startsWith("/\\")) return fallback
  // A control character can be used to smuggle one of the above past a
  // naive check; nothing legitimate here contains one.
  // eslint-disable-next-line no-control-regex -- matching control characters is the point
  if (/[\u0000-\u001f\u007f]/.test(path)) return fallback

  return path
}
