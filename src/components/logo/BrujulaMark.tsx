import type { CSSProperties } from "react";
import { MARK, MARK_LINE } from "@/components/logo/brand-paths";

type Props = {
  /** Height in CSS pixels. */
  size?: number;
  /** Thinnest the outline may get, in CSS pixels. */
  minLine?: number;
  title?: string;
  className?: string;
  style?: CSSProperties;
};

/* The B. Filled with currentColor. At small sizes the hairline outline of
   the board would vanish, so it gets a stroke that keeps it at `minLine`. */
export function BrujulaMark({ size = 32, minLine = 1.25, title, className, style }: Props) {
  const extra = Math.max(0, (minLine * MARK.h) / size - MARK_LINE);
  const pad = extra / 2;
  const width = (size * (MARK.w + extra)) / (MARK.h + extra);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${-pad} ${-pad} ${MARK.w + extra} ${MARK.h + extra}`}
      width={width}
      height={size}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={className}
      style={{ display: "block", flexShrink: 0, ...style }}
    >
      {title ? <title>{title}</title> : null}
      <path
        d={MARK.d}
        fill="currentColor"
        fillRule="evenodd"
        stroke={extra ? "currentColor" : undefined}
        strokeWidth={extra || undefined}
        strokeLinejoin="round"
      />
    </svg>
  );
}
