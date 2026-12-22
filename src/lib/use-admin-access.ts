import { useEffect, useState } from "react"
import { codeReviewData } from "@/lib/code-review-client"

const CACHE_KEY = "brujula:admin-pending"

function storage<T>(run: () => T): T | undefined {
  try {
    return run()
  } catch {
    return undefined
  }
}

/**
 * How many people wait to be approved, for an admin; null for everyone else.
 *
 * Only asked when `BaseLayout` marked the page as having a GitHub session, so
 * visitors make no request. The last answer is shown at once, or the menu
 * would jump on every page. It only decides what the menu shows: the API
 * checks who is an admin.
 */
export function useAdminPending(): number | null {
  const [pending, setPending] = useState<number | null>(null)

  useEffect(() => {
    if (document.documentElement.dataset.github === undefined) {
      storage(() => sessionStorage.removeItem(CACHE_KEY))
      return
    }
    const cached = storage(() => sessionStorage.getItem(CACHE_KEY)) ?? null
    const cachedCount = cached === null ? NaN : Number(cached)
    if (Number.isInteger(cachedCount) && cachedCount >= 0) setPending(cachedCount)
    else storage(() => sessionStorage.removeItem(CACHE_KEY))
    const controller = new AbortController()
    codeReviewData
      .me(controller.signal)
      .then(({ access }) => {
        setPending(access.admin ? access.pending : null)
        if (access.admin) storage(() => sessionStorage.setItem(CACHE_KEY, String(access.pending)))
        else storage(() => sessionStorage.removeItem(CACHE_KEY))
      })
      .catch(() => {
        // The menu keeps what it had; every screen reports its own failures.
      })
    return () => controller.abort()
  }, [])

  return pending
}
