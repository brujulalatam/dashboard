import type { CSSProperties } from "react";
import { BrujulaMark } from "@/components/logo/BrujulaMark";

type Props = {
  size?: number | string;
  style?: CSSProperties;
  className?: string;
  title?: string;
  color?: string;
  // kept so older callsites still compile; the mark is one colour
  nodeColor?: string;
};

/* The B centred in a square box, for places that expect a square logo. */
export function BrujulaLogo({ size = 400, style, className, title = "Brújula", color }: Props) {
  const px = typeof size === "number" ? size : undefined;
  return (
    <span
      role="img"
      aria-label={title}
      className={className}
      style={{
        display: "inline-grid",
        placeItems: "center",
        width: size,
        height: size,
        color: color ?? "currentColor",
        ...style,
      }}
    >
      <BrujulaMark size={px ? Math.round(px * 0.8) : 320} style={px ? undefined : { height: "80%", width: "auto" }} />
    </span>
  );
}
