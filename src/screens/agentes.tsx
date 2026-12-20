import { useEffect, useMemo, useState } from "react"
import { Norte } from "@/components/norte"
import { AgentArt, OrbitIcon } from "@/components/orbit-icon"
import { Link } from "@/components/link"
import { useCatalogue } from "@/lib/use-catalogue"
import { type Listing } from "@/lib/registry"
import { MarketNotice, AgentStats, agentDestination } from "@/components/agent-record"
import { useI18n, type Key } from "@/lib/i18n"
import { EmptyState, ErrorState, Loading, resolveState } from "@/components/ui/states"

import {
  groupForChip,
  readPendingRequest,
  takeRequestFromUrl,
  type PendingRequest,
} from "@/lib/request-handoff"

const FEATURED = "pm-planner"

const GROUPS: { key: Key; tags: string[] }[] = [
  {
    key: "home.group.planning",
    tags: ["planificación", "planificacion", "producto", "proyecto", "pm", "planning"],
  },
  {
    key: "home.group.research",
    tags: ["research", "web", "trends", "news", "monitoring", "competitive", "intelligence", "business"],
  },
  { key: "home.group.writing", tags: ["writing", "content", "blog", "summarize"] },
  { key: "home.group.technical", tags: ["architecture", "debate", "adr", "decision", "engineering"] },
  { key: "home.group.knowledge", tags: ["knowledge", "memory", "search", "learn"] },
]

export default function HomePage() {
  const { t, tl } = useI18n()
  const { skills, loading, error, warning, retry } = useCatalogue()
  const [onlyActive, setOnlyActive] = useState(false)
  const [query, setQuery] = useState("")
  const [group, setGroup] = useState<Key | null>(null)
  /** What the person asked for on the landing, if they came from there. */
  const [request, setRequest] = useState<PendingRequest | null>(null)

  // The landing hands its request over in the URL; it moves into the tab's
  // record (the next screen starts with it written) and out of the address.
  useEffect(() => {
    setRequest(takeRequestFromUrl() ?? readPendingRequest())
  }, [])

  /** Only the groups that actually match something in the registry today. */
  const groups = useMemo(() => {
    const present = new Set<string>()
    for (const s of skills) for (const tag of s.tags ?? []) present.add(tag.toLowerCase())
    return GROUPS.filter((g) => g.tags.some((tag) => present.has(tag)))
  }, [skills])

  // The landing chip ("Investigar", "Escribir"…) opens its group, once the
  // catalogue shows that the group has agents in it.
  const chipGroup = groupForChip(request?.chip)
  useEffect(() => {
    if (chipGroup && groups.some((g) => g.key === chipGroup)) setGroup(chipGroup)
  }, [chipGroup, groups])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const active = group ? GROUPS.find((g) => g.key === group) : null
    return skills.filter((s) => {
      if (onlyActive && !s.available) return false
      const tags = (s.tags ?? []).map((x) => x.toLowerCase())
      if (active && !active.tags.some((tag) => tags.includes(tag))) return false
      if (!q) return true
      // The individual tags stay searchable even though they are no longer
      // each a chip — that was the point of grouping rather than hiding.
      //
      // The group names are searchable too: offering "Investigación" as a
      // filter and then returning nothing for the same word typed into the
      // box reads as the search being broken.
      const groupNames = GROUPS.filter((g) => g.tags.some((tag) => tags.includes(tag))).map((g) =>
        t(g.key).toLowerCase(),
      )
      return [s.id, s.name, s.description, ...tags, ...groupNames].join(" ").toLowerCase().includes(q)
    })
  }, [skills, query, group, t, onlyActive])

  const featured = shown.find((s) => s.id === FEATURED)
  const rest = shown.filter((s) => s.id !== FEATURED)
  const state = resolveState({ loading, error, empty: shown.length === 0 })

  return (
    <div className="page catalogue">
      <section className="catalogue-hero is-dark">
        <Norte
          face={
            state === "loading"
              ? "thinking"
              : state === "error"
                ? "error"
                : state === "empty"
                  ? "attentive"
                  : query || group
                    ? "ready"
                    : request
                      ? "wink"
                      : "idle"
          }
        />
        <div className="section-label">{t("home.kicker")}</div>
        <h1 className="t-hero">
          {t("home.titleA")} <span>{t("home.titleB")}</span>
        </h1>
        <p className="t-intro">{t("home.intro")}</p>
      </section>
      {request?.prompt && (
        <p className="request-note" data-testid="landing-request">
          <OrbitIcon name="spark" />
          {t("home.request", { prompt: request.prompt })}
        </p>
      )}

      <MarketNotice warning={warning} retry={retry} />
      <section className="catalogue-tools">
        <div className="catalogue-search">
          <OrbitIcon name="search" />
          <input
            className="input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("home.search")}
            aria-label={t("home.searchLabel")}
          />
        </div>
        <div className="catalogue-filters">
          <button className="chip" aria-pressed={group === null} onClick={() => setGroup(null)}>
            {t("home.all")}
          </button>
          {groups.map((g) => (
            <button
              key={g.key}
              className="chip"
              aria-pressed={group === g.key}
              onClick={() => setGroup(group === g.key ? null : g.key)}
            >
              {t(g.key)}
            </button>
          ))}
        </div>
        <div className="market-tools">
          <label>
            <input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} />
            {t("market.filters")}
          </label>
          <Link href="/explore">{t("market.more")} →</Link>
        </div>
      </section>

      {/* Exactly one of these four. `resolveState` is what guarantees it. */}
      {state === "loading" && <Loading title={t("home.loading")} />}

      {state === "error" && (
        <>
          <ErrorState title={t("home.error")} hint={t("home.errorHint")} detail={error} />
          <button className="btn-ghost" onClick={retry}>
            {t("common.retry")}
          </button>
        </>
      )}

      {state === "empty" && (
        <>
          <EmptyState
            title={skills.length ? t("home.empty") : t("market.zero")}
            hint={skills.length ? t("home.emptyHint") : undefined}
          />
          {skills.length > 0 && (
            <button
              className="btn-ghost"
              onClick={() => {
                setOnlyActive(false)
                setGroup(null)
                setQuery("")
              }}
            >
              {t("market.reset")}
            </button>
          )}
        </>
      )}

      {state === "ready" && (
        <>
          <h2 className="catalogue-count" aria-live="polite">
            {t("home.also")} <span>{shown.length}</span>
          </h2>
          {featured && <FeaturedCard skill={featured} t={t} tl={tl} />}

          {rest.length > 0 && (
            <section style={{ paddingBottom: 60 }}>
              <div className="skill-grid">
                {rest.map((s) => (
                  <Link key={s.id} href={agentDestination(s.id, "catalogue")} style={{ textDecoration: "none", color: "inherit" }}>
                    <div className="card skill-card">
                      <AgentArt id={s.id} tags={s.tags ?? []} />
                      <h3 className="t-h3">{s.name}</h3>
                      <div className="t-small t-wrap" style={{ flex: 1 }}>
                        {s.description}
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
                        {(s.tags ?? []).slice(0, 3).map((tag) => (
                          <span key={tag} className="tag">
                            {tag}
                          </span>
                        ))}
                      </div>
                      <AgentStats agent={s} />
                      <span className="market-link">{t("market.view")} →</span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

function FeaturedCard({ skill, t, tl }: { skill: Listing; t: (k: Key) => string; tl: (k: Key) => string[] }) {
  return (
    <section className="card featured-agent">
      <Link href={agentDestination(skill.id, "catalogue")} className="planner-link">
        <div>
          <span className="planner-label">
            <OrbitIcon name="spark" /> {t("home.startHere")}
          </span>
          <h3 className="t-h2">{skill.name}</h3>
          <p className="t-small t-wrap">{skill.description}</p>
        </div>
        <div className="planner-action">
          <AgentStats agent={skill} />
          <span className="btn-primary btn-sm">{t("market.view")} →</span>
        </div>
      </Link>
      <details>
        <summary>{t("home.details")}</summary>
        <div className="planner-details">
          <ul>
            {tl("home.featureList").map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
          {skill.examples && skill.examples.length > 0 && (
            <div>
              <div className="field-label">{t("home.examples")}</div>
              {skill.examples.slice(0, 2).map((e) => (
                <p key={e} className="t-wrap">
                  “{e}”
                </p>
              ))}
            </div>
          )}
        </div>
      </details>
    </section>
  )
}
