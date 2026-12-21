import { useCallback, useEffect, useRef, useState } from "react"

export type LoadState<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; error: unknown }

/**
 * Runs `loader` once on mount (when `enabled`), cancels it on unmount, and
 * runs it again on `reload`. The loader starts every request it needs at once.
 */
export function useLoad<T>(loader: (signal: AbortSignal) => Promise<T>, enabled = true) {
  const [state, setState] = useState<LoadState<T>>({ status: "loading" })
  const controller = useRef<AbortController | null>(null)
  const latest = useRef(loader)
  latest.current = loader

  const reload = useCallback(() => {
    controller.current?.abort()
    const current = new AbortController()
    controller.current = current
    setState({ status: "loading" })
    latest.current(current.signal).then(
      (data) => !current.signal.aborted && setState({ status: "ready", data }),
      (error: unknown) => !current.signal.aborted && setState({ status: "error", error }),
    )
  }, [])

  useEffect(() => {
    if (enabled) reload()
    return () => controller.current?.abort()
  }, [enabled, reload])

  return { state, reload, setState }
}
