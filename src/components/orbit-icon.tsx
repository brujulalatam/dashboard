import { Px, type IconName } from "@/components/px"

const paths = {
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6',
  pen: 'm4 16 13-13 4 4-13 13-5 1ZM14 6l4 4',
  eye: 'M2 12q10-15 20 0-10 15-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  scale: 'M12 3v18m-4 0h8M4 6h16M5 6l-3 9q3 4 6 0ZM2 15h6M19 6l-3 9q3 4 6 0ZM16 15h6',
  bars: 'M4 20v-6m7 6V9m7 11V4',
  brain: 'M12 5C8 0 4 4 5 8c-4 1-4 8 0 9 0 5 5 6 7 2 2 4 7 3 7-2 4-1 4-8 0-9 1-4-3-8-7-3v14M5 8q0 3 3 3m11-3q0 3-3 3m-8 5-3 1m11-1 3 1',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0',
  up: 'M12 21V3m-7 7 7-7 7 7',
  right: 'M3 12h18m-7-7 7 7-7 7',
  lock: 'M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0v3m-4 5v2',
  list: "M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1",
  shield: "M12 2 3 6v5q0 6 9 11 9-5 9-11V6ZM8 12l3 3 5-6",
  spark: "M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2Z",
  code: "M8 6l-6 6 6 6m8-12 6 6-6 6",
  coin: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM8 12h8M12 8v8",
  chat: "M3 4h18v13H9l-6 4Z",
}

export function OrbitIcon({ name }: { name: IconName | keyof typeof paths }) {
  if (!(name in paths)) return <Px name={name as IconName} />
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name as keyof typeof paths]} />
    </svg>
  )
}

// Presentation only. Routes and filtering always use the original registry data.
const symbols = { research: "search", rivals: "eye", writing: "pen", trends: "bars", decisions: "scale", memory: "brain" } as const

function motif(value: string) {
  if (/competitive|rival/.test(value)) return "rivals"
  if (/news|trend|monitor/.test(value)) return "trends"
  if (/writ|blog|content|summar/.test(value)) return "writing"
  if (/debate|decision|adr|engineer/.test(value)) return "decisions"
  if (/research/.test(value)) return "research"
  if (/knowledge|memory|learn/.test(value)) return "memory"
  return "research"
}

export function AgentArt({ id, tags }: { id: string; tags: string[] }) {
  const kind = motif([id, ...tags].join(" ").toLowerCase())
  return (
    <div className="skill-art" data-kind={kind} aria-hidden="true">
      <span><OrbitIcon name={symbols[kind]} /></span>
      <svg viewBox="0 0 200 132" fill="none" stroke="currentColor" aria-hidden="true">
        {Array.from({ length: 11 }, (_, i) => {
          switch (kind) {
            case 'research': return <circle key={i} cx="108" cy="66" r={10+i*6} />;
            case 'rivals': return <ellipse key={i} cx={64+i*8} cy="68" rx="32" ry="50" transform="rotate(30 105 66)" />;
            case 'writing': return <path key={i} d={`M10 ${52+i*5} Q65 ${-20+i*12} 96 ${55+i*6} T200 ${45+i*4}`} />;
            case 'trends': return <path key={i} d={`M15 ${110+i*4} L65 ${50+i*4} L100 ${75+i*4} L177 ${i*4}`} />;
            case 'decisions': return <rect key={i} x="64" y="28" width="78" height="78" rx="14" transform={`rotate(${i*8} 103 67)`} />;
            case 'memory': return <ellipse key={i} cx="105" cy="67" rx="61" ry="21" transform={`rotate(${i*16} 105 67)`} />;
          }
        })}
      </svg>
      <span className="open-skill">↗</span>
    </div>
  )
}
