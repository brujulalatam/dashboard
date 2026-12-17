/**
 * A plain anchor with the shape of Next's `Link`.
 *
 * Screens are separate pages, so a link is a normal navigation; keeping the
 * component means the screens read the same as before the move to Astro.
 */

import type { AnchorHTMLAttributes } from "react"

export type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }

export function Link({ href, children, ...rest }: LinkProps) {
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  )
}
