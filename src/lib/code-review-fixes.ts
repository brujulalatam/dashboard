/**
 * Where each finding of a report stands with its fixes, from the fixes the
 * API lists (newest first). Mirrors the API's rule for what "fix all" takes:
 * a finding is covered while a fix is working on it, or once a pull request
 * holds its fix.
 */

import { codeBlocks, redactSecrets } from "@/lib/code-review-markdown"
import type { FixOption, FixOutcome, FixOutcomeStatus, PreparedChange, ReportFix } from "@/lib/code-review-types"

/** What the running fix of a finding was asked to do, when a person picked something. */
/** An option with its 1-based position in the list the backend stored: that is the number a pick posts. */
export type NumberedOption = FixOption & { number: number }

export type ChoiceSummary = { kind: "option"; number: number; title: string } | { kind: "apply" }

export type FindingFixState =
  | { kind: "fixing"; choice: ChoiceSummary | null }
  /** `pull` is null while the fix that fixed it is still running: its pull request opens at the end. */
  | { kind: "fixed"; pull: { number: number; url: string } | null; note: string }
  /**
   * `options` and `change` only for a finding left to a person (`human`); empty and null otherwise.
   * `fixId` is the fix the outcome came from: a pick names it, so the API acts on what the page showed.
   */
  | { kind: "outcome"; fixId: string; status: FixOutcomeStatus; note: string; options: NumberedOption[]; change: PreparedChange | null }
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
 * A note Lyzard wrote with more than one paragraph (a diff to apply by hand, say) is shown as
 * Markdown below the finding's state instead of inline next to it.
 */
export const isBlockNote = (note: string): boolean => note.includes("\n")

/**
 * The diff in a note's code block, for its copy button: the block exactly as the page shows it,
 * through the same parser. Null when there is none, or when the note quotes something the page
 * redacts: the copy would then either differ from what is shown or not apply.
 */
export function noteDiff(note: string): string | null {
  if (redactSecrets(note) !== note) return null
  const block = codeBlocks(note).find((candidate) => candidate.info === "diff")
  return block ? `${block.code}\n` : null
}

/** The choice of a fix, without what the page does not show while it runs. */
function choiceSummary(fix: ReportFix): ChoiceSummary | null {
  const choice = fix.choice
  if (!choice) return null
  return choice.kind === "option" ? { kind: "option", number: choice.number, title: choice.title } : { kind: "apply" }
}

/** An outcome as the page shows it: a person's options and prepared change only when it was left to them. */
function outcomeState(fix: ReportFix, outcome: FixOutcome): FindingFixState {
  const human = outcome.status === "human"
  const options: NumberedOption[] = human
    ? (outcome.options ?? []).map((option, index) => ({ ...option, number: index + 1 })).filter((option) => option.title.trim() !== "").slice(0, 3)
    : []
  const change = human && outcome.change && outcome.change.diff.trim() !== "" && outcome.change.edits.length > 0 ? outcome.change : null
  return { kind: "outcome", fixId: fix.id, status: outcome.status, note: outcome.note, options, change }
}

/**
 * The diff of a prepared change, for the page to show and copy as it is. Null when it quotes
 * something the page would redact: a redacted diff would not apply, and the raw one would bypass it.
 */
export function preparedDiff(change: PreparedChange): string | null {
  const diff = change.diff.endsWith("\n") ? change.diff : `${change.diff}\n`
  return redactSecrets(diff) === diff ? diff : null
}

/**
 * Each finding's state: being fixed, fixed in a pull request, or what the
 * newest finished fix said about it. Findings no fix has touched are absent.
 */
export function findingFixStates(fixes: readonly ReportFix[]): Map<string, FindingFixState> {
  const states = new Map<string, FindingFixState>()
  // A running fix saves each finding's outcome as it goes: a finding shows it
  // at once ("fixed" before its pull request exists), the rest are being fixed.
  for (const fix of fixes) {
    if (!isActiveFix(fix)) continue
    for (const id of fix.findingIds) {
      if (states.has(id)) continue
      const outcome = fix.outcomes.find((item) => item.findingId === id)
      if (!outcome) states.set(id, { kind: "fixing", choice: choiceSummary(fix) })
      else if (outcome.status === "fixed") states.set(id, { kind: "fixed", pull: null, note: outcome.note })
      else states.set(id, outcomeState(fix, outcome))
    }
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
      if (outcome) states.set(id, outcomeState(fix, outcome))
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

export type FixProgress = {
  /** Findings this fix already went through. */
  done: number
  /** Of those, the ones it fixed. */
  fixed: number
  total: number
  /** `done` over `total`, 0 to 100. */
  percent: number
}

/** How far a fix is: findings gone through and fixed, out of the ones it took. */
export function fixProgress(fix: ReportFix): FixProgress {
  const ids = new Set(fix.findingIds)
  const seen = fix.outcomes.filter((outcome) => ids.has(outcome.findingId))
  const total = ids.size
  const done = fix.status === "done" || fix.status === "failed" ? total : Math.min(total, seen.length)
  const fixed = seen.filter((outcome) => outcome.status === "fixed").length
  return { done, fixed, total, percent: total === 0 ? 100 : Math.round((done / total) * 100) }
}

/** How much of the report is fixed, by the findings' states. */
export function reportFixProgress(findingIds: readonly string[], states: ReadonlyMap<string, FindingFixState>) {
  const total = findingIds.length
  const fixed = findingIds.filter((id) => states.get(id)?.kind === "fixed").length
  const fixing = findingIds.filter((id) => states.get(id)?.kind === "fixing").length
  return { fixed, fixing, total, percent: total === 0 ? 0 : Math.round((fixed / total) * 100) }
}

