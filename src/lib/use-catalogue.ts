import { useEffect, useState } from "react"
import { realAgents } from "@/lib/local-demo"
import { getAgentCard } from "@/lib/api"
import { useI18n } from "@/lib/i18n"
import { mergeCatalogue, readRegistry, type Listing } from "@/lib/registry"

interface Catalogue {
  skills: Listing[]
  contract?: string
  warning?: "live.offline" | "live.locked" | "market.offline" | "market.missingSkills"
  error?: string
  loading: boolean
}
const initial: Catalogue = { skills: [], loading: true }

export function useCatalogue(handle?: string) {
  const { lang } = useI18n()
  const [data, setData] = useState<Catalogue>(initial)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
    setData(initial)
    Promise.allSettled([getAgentCard(lang, signal), readRegistry(signal, handle)]).then(
      ([card, registry]) => {
        if (controller.signal.aborted) return
        const meta =
          card.status === "fulfilled" && Array.isArray(card.value.skills) ? card.value.skills : null
        const live = registry.status === "fulfilled" ? registry.value : null
        if (!meta && !live) {
          setData({
            ...initial,
            loading: false,
            error: card.status === "rejected" ? String(card.reason.message) : "Registry",
          })
          return
        }
        const skills = mergeCatalogue(meta ?? [], live?.agents ?? []).filter(
          (s) =>
            (!realAgents || meta?.some((m) => m.id === s.id)) && (handle === undefined || s.id === handle),
        )
        setData({
          skills,
          contract: live?.contract,
          loading: false,
          warning:
            realAgents && !live
              ? registry.status === "rejected" && registry.reason?.message === "Registry HTTP 401"
                ? "live.locked"
                : "live.offline"
              : !live
                ? "market.offline"
                : !meta
                  ? "market.missingSkills"
                  : undefined,
        })
      },
    )
    return () => controller.abort()
  }, [lang, handle, attempt])
  return { ...data, retry: () => setAttempt((n) => n + 1) }
}
