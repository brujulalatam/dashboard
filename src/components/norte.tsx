const faces = {
  idle: ['M52 57v10M76 57v10', 'M60 69Q64 73 68 69'],
  attentive: ['M52 60v7M76 55v13', 'M62 71h4'],
  thinking: ['M47 62h9M72 62h9', 'M62 71h6'],
  ready: ['M46 64Q52 54 58 64M70 64Q76 54 82 64', 'M58 69Q64 77 70 69'],
  error: ['M48 63l8 -4M72 59l8 4', 'M60 72Q64 67 68 72'],
  wink: ['M47 58l9 5 -9 3M76 56v11', 'M60 70Q65 74 70 68'],
} as const

/** Decorative companion. The actual status is announced by the result list. */
export function Norte({ face = "idle" }: { face?: keyof typeof faces }) {
  const [eyes, mouth] = faces[face]
  return (
    <svg className="norte" data-face={face} viewBox="-24 -10 176 148" aria-hidden="true">
      <path transform="rotate(-18 64 68)" d="M-15 68a79 23 0 0 1 158 0" fill="none" stroke="#A8BDF8" strokeWidth="1.55" />
      <g className="star">
        <path fill="#FAFBFF" d="M60 10 Q64 -1 68 10 C77 43 84 50 117 59 Q131 64 117 69 C84 78 77 85 68 118 Q64 129 60 118 C51 85 44 78 11 69 Q-3 64 11 59 C44 50 51 43 60 10Z" />
        <g className="gaze" stroke="#080C20" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <g transform="rotate(-6 64 64)">
            <path strokeWidth={face === "idle" || face === "attentive" ? 7.6 : 5.6} d={eyes} />
            <path strokeWidth="2.7" d={mouth} />
          </g>
        </g>
      </g>
      <g transform="rotate(-18 64 68)">
        <path d="M-15 68a79 23 0 0 0 158 0" fill="none" stroke="#A8BDF8" strokeWidth="1.55" />
        <circle className="satellite" cx="22" cy="87.48" r="4.4" fill="#A8BDF8" />
      </g>
    </svg>
  )
}
