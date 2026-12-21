/**
 * The pieces every code review screen shares, in React: the GitHub account
 * with its sign-out, notices, the load error, the sign-in panel, the
 * severity strip, skeletons while data loads, and the progress bar of a fix.
 */

import { avatarUrl, sortBySeverity } from "@/lib/code-review-format"
import { WARNING_NOTICES, signInUrl, type Notice } from "@/lib/code-review-paths"
import type { Severity, WebUser } from "@/lib/code-review-types"
import { useI18n } from "@/lib/i18n"
import "@/styles/code-review-live.css"

/** HTML the markdown renderer built: it escapes model text before adding its own tags. */
export function Html({ html, as: Tag = "div", className }: { html: string; as?: "div" | "span" | "li"; className?: string }) {
  return <Tag className={className} dangerouslySetInnerHTML={{ __html: html }} />
}

export function GitHubAccount({ user, csrf }: { user: WebUser; csrf: string | null }) {
  const { t } = useI18n()
  const avatar = avatarUrl(user.avatarUrl)
  return (
    <div className="cr-who">
      {avatar && <img src={avatar} alt="" width={24} height={24} />}
      <span className="login" title={user.name ?? user.login}>
        {t("cr.signedInAs", { login: user.login })}
      </span>
      {csrf && (
        <form method="post" action="/code-review/logout">
          <input type="hidden" name="_csrf" value={csrf} />
          <button className="btn-ghost btn-sm btn-inline" type="submit">
            {t("cr.signOut")}
          </button>
        </form>
      )}
    </div>
  )
}

export function CrNotice({ notice, closeHref }: { notice: Notice | null; closeHref: string }) {
  const { t } = useI18n()
  if (!notice) return null
  return (
    <div className={`cr-notice${WARNING_NOTICES.has(notice) ? " is-warn" : ""}`} role="status">
      <p>{t(`cr.notice.${notice}`)}</p>
      <a className="cr-close" href={closeHref} aria-label={t("common.close")}>
        ×
      </a>
    </div>
  )
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <div className="state state-error" role="alert">
      <p className="state-title">{t("cr.loadError")}</p>
      <p className="state-hint">{t("cr.loadErrorHint")}</p>
      <div className="state-actions">
        <button className="btn-ghost btn-sm btn-inline" type="button" onClick={onRetry}>
          {t("common.retry")}
        </button>
      </div>
    </div>
  )
}

export function ScaleStrip({ severities, variant, pending }: { severities: Severity[]; variant?: "mini" | "hero"; pending?: number }) {
  const sorted = sortBySeverity(severities.map((severity) => ({ severity }))).map((entry) => entry.severity)
  const classes = ["cr-scales", variant === "mini" && "is-mini", variant === "hero" && "is-hero", pending ? "is-pending" : sorted.length === 0 && "is-clean"]
  return (
    <div className={classes.filter(Boolean).join(" ")} aria-hidden="true">
      {pending
        ? Array.from({ length: pending }, (_, index) => <span key={index} className="cr-scale" />)
        : sorted.length === 0
          ? <span className="cr-scale" />
          : sorted.map((severity, index) => <span key={index} className={`cr-scale sev-${severity}`} />)}
    </div>
  )
}

const SAMPLE: Severity[] = ["critical", "major", "major", "minor", "minor", "minor", "nit", "nit", "nit", "nit"]

export function SignInPanel({ returnTo }: { returnTo: string }) {
  const { t, tl } = useI18n()
  return (
    <section className="card" style={{ padding: "clamp(20px, 3vw, 32px)" }}>
      <ScaleStrip severities={SAMPLE} variant="hero" />
      <ul className="cr-features">
        {tl("cr.featureList").map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <a className="btn-primary btn-inline" href={signInUrl(returnTo)}>
        {t("cr.signIn")} →
      </a>
      <p className="t-small" style={{ margin: "16px 0 0", maxWidth: "60ch" }}>
        {t("cr.signInNote")}
      </p>
    </section>
  )
}

/** A gray block standing in for text that is loading. */
export function Skeleton({ width = "100%", height = 14, className }: { width?: string | number; height?: number; className?: string }) {
  return <span className={`cr-sk${className ? ` ${className}` : ""}`} style={{ width, height }} aria-hidden="true" />
}

/** Rows of a list that is loading, shaped like `.cr-rows`. */
export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  const { t } = useI18n()
  return (
    <ul className="cr-rows" aria-busy="true" aria-label={t("common.loading")}>
      {Array.from({ length: rows }, (_, index) => (
        <li key={index}>
          <div style={{ flex: 1 }}>
            <Skeleton width={`${46 - index * 7}%`} height={15} />
            <Skeleton width={`${70 - index * 9}%`} height={11} className="is-line" />
          </div>
          <Skeleton width={56} height={10} />
        </li>
      ))}
    </ul>
  )
}

/** The account block while `me` loads. */
export function SkeletonAccount() {
  return (
    <div className="cr-who" aria-hidden="true">
      <Skeleton width={24} height={24} className="is-round" />
      <Skeleton width={140} height={12} />
    </div>
  )
}

export function ProgressBar({ percent, label }: { percent: number; label: string }) {
  const value = Math.max(0, Math.min(100, Math.round(percent)))
  return (
    <div className="cr-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={label}>
      <span style={{ width: `${value}%` }} />
    </div>
  )
}
