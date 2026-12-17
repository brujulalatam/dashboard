/**
 * Formatting and links for the code review screens: dates, figures, model
 * text and the Stellar explorer. Pure functions, no I/O.
 */

import type { AnchorInfo, ProjectFinding, ProjectReport, PullStatus, Severity, WebRepo } from "@/lib/code-review-types"
import { KNOWN_CATEGORIES, KNOWN_STEPS, SEVERITIES, SEVERITY_RANK } from "@/lib/code-review-types"
import type { Key } from "@/lib/i18n/translate"
import type { Lang } from "@/lib/i18n/lang"

const locale = (lang: Lang): string => (lang === "es" ? "es-AR" : "en-US")

/** A date as people read it, in UTC so every reader sees the same time. */
export function formatDate(iso: string, lang: Lang): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const text = new Intl.DateTimeFormat(locale(lang), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date)
  return `${text} UTC`
}

/** 120000 → "120 mil" / "120K". */
export function compact(value: number, lang: Lang): string {
  return new Intl.NumberFormat(locale(lang), { notation: "compact", maximumFractionDigits: 1 }).format(value)
}

export function usd(value: number): string {
  return `US$${value < 0.01 ? value.toFixed(4) : value.toFixed(2)}`
}

/** Most severe first: the order the scale strip draws them in. */
export function sortBySeverity<T extends Pick<ProjectFinding, "severity">>(findings: T[]): T[] {
  return [...findings].sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity])
}

/** How many findings of each severity, leaving out the ones with none. */
export function severityCounts(findings: Pick<ProjectFinding, "severity">[]): { severity: Severity; count: number }[] {
  return SEVERITIES.map((severity) => ({
    severity,
    count: findings.filter((finding) => finding.severity === severity).length,
  })).filter((entry) => entry.count > 0)
}

/** Findings grouped by severity, most severe group first, empty groups left out. */
export function groupBySeverity(findings: ProjectFinding[]): { severity: Severity; findings: ProjectFinding[] }[] {
  return SEVERITIES.map((severity) => ({
    severity,
    findings: findings.filter((finding) => finding.severity === severity),
  })).filter((group) => group.findings.length > 0)
}

/** The finding's lines on GitHub, at the reviewed commit when there is one. */
export function findingUrl(repo: Pick<WebRepo, "htmlUrl">, report: Pick<ProjectReport, "sha" | "branch">, finding: ProjectFinding): string {
  const path = finding.path.split("/").map(encodeURIComponent).join("/")
  const lines = finding.endLine > finding.startLine ? `#L${finding.startLine}-L${finding.endLine}` : `#L${finding.startLine}`
  const ref = (report.sha ?? report.branch).split("/").map(encodeURIComponent).join("/")
  return `${repo.htmlUrl}/blob/${ref}/${path}${lines}`
}

/** stellar.expert for the anchor's network ("testnet" unless it says public/mainnet). */
function explorer(network: string): string {
  const name = network.toLowerCase()
  return name === "public" || name === "mainnet" || name === "pubnet"
    ? "https://stellar.expert/explorer/public"
    : "https://stellar.expert/explorer/testnet"
}

/** Only links to the Stellar explorer are rendered; anything else is dropped. */
function explorerLink(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === "https:" && url.hostname === "stellar.expert" ? url.toString() : null
  } catch {
    return null
  }
}

/** The transaction that recorded the report: the API's link, or one built from the hash. */
export function anchorTxUrl(anchor: AnchorInfo): string | null {
  const given = explorerLink(anchor.txUrl)
  if (given) return given
  return anchor.txHash && /^[0-9a-f]{64}$/i.test(anchor.txHash) ? `${explorer(anchor.network)}/tx/${anchor.txHash}` : null
}

/** The contract that holds the record: the API's link, or one built from its address. */
export function anchorContractUrl(anchor: AnchorInfo): string | null {
  const given = explorerLink(anchor.contractUrl)
  if (given) return given
  return anchor.contractId && /^C[A-Z2-7]{55}$/.test(anchor.contractId)
    ? `${explorer(anchor.network)}/contract/${anchor.contractId}`
    : null
}

/** "CC44…L3RN" — an identifier short enough for a line of text. */
export function shortId(value: string, head = 4, tail = 4): string {
  return value.length > head + tail + 1 ? `${value.slice(0, head)}…${value.slice(-tail)}` : value
}

/** Only links to GitHub are rendered for repositories and pull requests. */
export function githubLink(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === "https:" && url.hostname === "github.com" ? url.toString() : null
  } catch {
    return null
  }
}

/** GitHub avatars take a size; anything not on GitHub's avatar host is dropped. */
export function avatarUrl(value: string | null | undefined, size = 64): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol !== "https:" || url.hostname !== "avatars.githubusercontent.com") return null
    url.searchParams.set("s", String(size))
    return url.toString()
  } catch {
    return null
  }
}

/** The label key of a finding category, or null for one without a translation (shown as sent). */
export function categoryKey(category: string): Key | null {
  return (KNOWN_CATEGORIES as readonly string[]).includes(category) ? (`cr.category.${category}` as Key) : null
}

/** The label key of a progress step, or null for one without a translation. */
export function stepKey(step: string): Key | null {
  return (KNOWN_STEPS as readonly string[]).includes(step) ? (`cr.progress.${step}` as Key) : null
}

/** What the pull request list says about Lyzard on one pull request. */
export interface PullSummary {
  /** The state, most urgent first: reviewing, paused, failed, or the verdict. */
  label: Key | null
  /** The pull request has commits Lyzard has not reviewed yet. */
  outdated: boolean
  /** One entry per open finding, for the scale strip. */
  severities: Severity[]
  openFindings: number
  /** Lyzard's comment on GitHub. */
  commentUrl: string | null
}

const VERDICTS: string[] = ["approve", "comment", "request_changes"]

export function pullSummary(status: PullStatus | null): PullSummary | null {
  if (!status) return null
  const severities = SEVERITIES.flatMap((severity) =>
    Array.from({ length: Math.max(0, Math.min(Number(status.openFindings?.[severity]) || 0, 50)) }, () => severity),
  )
  let label: Key | null = null
  if (status.reviewingSha) label = "cr.pull.reviewing"
  else if (status.paused) label = "cr.pull.paused"
  else if (status.review?.error) label = "cr.pull.failed"
  else if (status.review && VERDICTS.includes(status.review.verdict)) label = `cr.pull.verdict.${status.review.verdict}` as Key
  const outdated = !status.reviewingSha && !!status.review && !!status.headSha && status.review.sha !== status.headSha
  return { label, outdated, severities, openFindings: severities.length, commentUrl: githubLink(status.commentUrl) }
}
