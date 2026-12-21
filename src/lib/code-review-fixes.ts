/**
 * Where each finding of a report stands with its fixes, from the fixes the
 * API lists (newest first). Mirrors the API's rule for what "fix all" takes:
 * a finding is covered while a fix is working on it, or once a pull request
 * holds its fix.
 */

import type { FixOutcomeStatus, ReportFix } from "@/lib/code-review-types"

export type FindingFixState =
  | { kind: "fixing" }
  | { kind: "fixed"; pull: { number: number; url: string }; note: string }
  | { kind: "outcome"; status: FixOutcomeStatus; note: string }
  | { kind: "error"; error: string | null }

export const isActiveFix = (fix: ReportFix): boolean => fix.status === "queued" || fix.status === "running"

/** Findings the next "fix all" leaves out. */
export function coveredFindings(fixes: readonly ReportFix[]): Set<string> {
  const covered = new Set<string>()
  for (const fix of fixes) {
    if (isActiveFix(fix)) fix.findingIds.forEach((id) => covered.add(id))
    else if (fix.status === "done" && fix.pull)
      fix.outcomes.filter((outcome) => outcome.status === "fixed").forEach((outcome) => covered.add(outcome.findingId))
  }
  return covered
}

/**
 * Each finding's state: being fixed, fixed in a pull request, or what the
 * newest finished fix said about it. Findings no fix has touched are absent.
 */
export function findingFixStates(fixes: readonly ReportFix[]): Map<string, FindingFixState> {
  const states = new Map<string, FindingFixState>()
  for (const fix of fixes) {
    if (!isActiveFix(fix)) continue
    fix.findingIds.forEach((id) => states.set(id, { kind: "fixing" }))
  }
  for (const fix of fixes) {
    if (fix.status !== "done" || !fix.pull) continue
    for (const outcome of fix.outcomes) {
      if (outcome.status !== "fixed" || states.has(outcome.findingId)) continue
      states.set(outcome.findingId, { kind: "fixed", pull: { number: fix.pull.number, url: fix.pull.url }, note: outcome.note })
    }
  }
  for (const fix of fixes) {
    if (isActiveFix(fix)) continue
    for (const id of fix.findingIds) {
      if (states.has(id)) continue
      if (fix.status === "failed") {
        states.set(id, { kind: "error", error: fix.error })
        continue
      }
      const outcome = fix.outcomes.find((item) => item.findingId === id)
      if (outcome) states.set(id, { kind: "outcome", status: outcome.status, note: outcome.note })
    }
  }
  return states
}

/** How many findings of each outcome a finished fix has. */
export function outcomeCounts(fix: ReportFix): Record<FixOutcomeStatus, number> {
  const counts: Record<FixOutcomeStatus, number> = { fixed: 0, human: 0, "not-a-problem": 0, failed: 0 }
  fix.outcomes.forEach((outcome) => (counts[outcome.status] += 1))
  return counts
}
