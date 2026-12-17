import { useId } from "react";
import { LINES } from "@/components/logo/brand-paths";

type Stop = [offset: number, opacity: number];

function Fade({ id, x1, y1, x2, y2, stops }: { id: string; x1: number; y1: number; x2: number; y2: number; stops: Stop[] }) {
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>
      {stops.map(([o, a]) => (
        <stop key={o} offset={o} stopColor="currentColor" stopOpacity={a} />
      ))}
    </linearGradient>
  );
}

const line = { fill: "none", strokeWidth: 1, vectorEffect: "non-scaling-stroke" } as const;

/* The brand board's background: a crosshair and an arc in the top-left
   corner, a vertical line and two crossing arcs in the bottom-right.
   Static, hairline, in currentColor. The parent must be `relative`. */
export function BrandLines({ corners = "both", className = "" }: { corners?: "both" | "tl" | "br"; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <div aria-hidden="true" className={"pointer-events-none absolute inset-0 overflow-hidden " + className}>
      {corners !== "br" && (
        <svg viewBox="0 0 520 580" className="absolute left-0 top-0 w-[clamp(170px,31%,520px)]">
          <defs>
            <Fade id={`${id}v`} x1={0} y1={0} x2={0} y2={560} stops={[[0, 0.35], [0.08, 0.9], [0.7, 0.9], [1, 0]]} />
            <Fade id={`${id}h`} x1={0} y1={0} x2={470} y2={0} stops={[[0, 0.15], [0.2, 1], [0.6, 0.9], [1, 0]]} />
            <Fade id={`${id}a`} x1={0} y1={355} x2={500} y2={0} stops={[[0, 0.45], [0.2, 0.85], [0.35, 1], [1, 1]]} />
          </defs>
          <path d="M251.5 0V560" stroke={`url(#${id}v)`} {...line} />
          <path d="M0 194H470" stroke={`url(#${id}h)`} {...line} />
          <path d={LINES.topLeftArc} stroke={`url(#${id}a)`} {...line} />
        </svg>
      )}
      {corners !== "tl" && (
        <svg viewBox="1180 330 492 611" className="absolute bottom-0 right-0 w-[clamp(160px,29.5%,492px)]">
          <defs>
            <Fade id={`${id}w`} x1={0} y1={330} x2={0} y2={941} stops={[[0, 0], [0.28, 0.7], [0.4, 0.95], [0.65, 0.95], [1, 0.2]]} />
            <Fade id={`${id}b`} x1={1668} y1={514} x2={1274} y2={939} stops={[[0, 0.35], [0.2, 1], [0.75, 1], [1, 0.5]]} />
            <Fade id={`${id}c`} x1={1669} y1={707} x2={1193} y2={939} stops={[[0, 0.65], [0.15, 1], [1, 0.9]]} />
          </defs>
          <path d="M1535.5 330V941" stroke={`url(#${id}w)`} {...line} />
          <path d={LINES.bottomRightArcA} stroke={`url(#${id}b)`} {...line} />
          <path d={LINES.bottomRightArcB} stroke={`url(#${id}c)`} {...line} />
        </svg>
      )}
    </div>
  );
}
