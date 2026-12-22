/** What a screen that runs agents shows to someone who may not use it yet. */

import type { ClosedReason } from "@/lib/access-gate"
import { signInUrl } from "@/lib/code-review-paths"
import { useI18n } from "@/lib/i18n"

/** On the waitlist, or refused: the same words on every screen. */
export function WaitlistPanel({ blocked, onCheck }: { blocked: boolean; onCheck: () => void }) {
  const { t } = useI18n()
  return (
    <div className="state">
      <p className="state-title">{t(blocked ? "access.blockedTitle" : "access.pendingTitle")}</p>
      <p className="state-hint">{t(blocked ? "access.blockedHint" : "access.pendingHint")}</p>
      {!blocked && (
        <div className="state-actions">
          <button className="btn-ghost btn-sm btn-inline" type="button" onClick={onCheck}>
            {t("access.check")}
          </button>
        </div>
      )}
    </div>
  )
}

export function AccessClosed({ reason, returnTo }: { reason: ClosedReason; returnTo: string }) {
  const { t } = useI18n()
  const reload = () => window.location.reload()
  if (reason === "pending" || reason === "blocked") return <WaitlistPanel blocked={reason === "blocked"} onCheck={reload} />
  const signedOut = reason === "signed-out"
  return (
    <div className="state">
      <p className="state-title">{t(signedOut ? "access.signInTitle" : "access.unavailableTitle")}</p>
      <p className="state-hint">{t(signedOut ? "access.signInHint" : "access.unavailableHint")}</p>
      <div className="state-actions">
        {signedOut ? (
          <a className="btn-primary btn-sm btn-inline" href={signInUrl(returnTo)}>
            {t("cr.signIn")} →
          </a>
        ) : (
          <button className="btn-ghost btn-sm btn-inline" type="button" onClick={reload}>
            {t("common.retry")}
          </button>
        )}
      </div>
    </div>
  )
}
