import type { CSSProperties } from "react";
import { MARK, MARK_LINE, WORD } from "@/components/logo/brand-paths";

type Props = {
  /** Height of the B in CSS pixels; the lettering is sized from it. */
  height?: number;
  /** Show the B before the lettering (default) or the lettering alone. */
  mark?: boolean;
  /** Fill. Defaults to the surrounding text colour. */
  color?: string;
  /** Accessible name; pass "" when the lockup is decorative. */
  title?: string;
  className?: string;
  style?: CSSProperties;
};

/* Letters of the board sit 10–80 inside WORD's 90-unit box. */
const LETTER_TOP = 10;
const LETTER_H = 70;

/* Horizontal lockup: the B, then BRÚJULA with its wide tracking, both
   centred on one line. Letters are 36% of the B's height. */
export function BrujulaWordmark({ height = 24, mark = true, color, title = "Brújula", className, style }: Props) {
  const extra = mark ? Math.max(0, (1.25 * MARK.h) / height - MARK_LINE) : 0;
  const s = (MARK.h * 0.36) / LETTER_H;
  const gap = MARK.h * 0.3;
  const wx = mark ? MARK.w + gap : 0;
  const wy = MARK.h / 2 - (LETTER_TOP + LETTER_H / 2) * s;
  const vbW = wx + WORD.w * s;
  const vbH = mark ? MARK.h : LETTER_H * s * 1.15;
  const vbY = mark ? 0 : wy + (LETTER_TOP - LETTER_H * 0.075) * s;
  const pad = extra / 2;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${-pad} ${vbY - pad} ${vbW + extra} ${vbH + extra}`}
      height={height}
      width={(height * (vbW + extra)) / (vbH + extra)}
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      className={className}
      style={{ display: "block", flexShrink: 0, color, ...style }}
    >
      {title ? <title>{title}</title> : null}
      {mark ? (
        <path
          d={MARK.d}
          fill="currentColor"
          fillRule="evenodd"
          stroke={extra ? "currentColor" : undefined}
          strokeWidth={extra || undefined}
          strokeLinejoin="round"
        />
      ) : null}
      <path d={WORD.d} fill="currentColor" fillRule="evenodd" transform={`translate(${wx} ${wy}) scale(${s})`} />
    </svg>
  );
}
