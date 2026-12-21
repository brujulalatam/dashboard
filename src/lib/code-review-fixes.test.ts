// @vitest-environment node

/** Where each finding stands with its fixes, and what "fix all" would take. */

import { coveredFindings, findingFixStates, isBlockNote, noteDiff, outcomeCounts } from "@/lib/code-review-fixes"
import { reportFix } from "@/test/code-review-fixtures"

describe("report fixes", () => {
  test("a note with a diff to apply by hand is a block, and its diff can be copied", () => {
    const note = "Needs the Workflows permission.\n\nThe change:\n\n````diff\n--- a/ci.yml\n+++ b/ci.yml\n@@ -1 +1 @@\n-a\n+b\n````"
    expect(isBlockNote(note)).toBe(true)
    expect(isBlockNote("Uses `timingSafeEqual`")).toBe(false)
    expect(noteDiff(note)).toBe("--- a/ci.yml\n+++ b/ci.yml\n@@ -1 +1 @@\n-a\n+b\n")
    expect(noteDiff("Pick the retention policy.")).toBeNull()
    // What is copied is what is shown: a line the page reads as a fence ends the block for both.
    const early = "The change:\n\n````diff\n-a\n ```\n+b\n````"
    expect(noteDiff(early)).toBe("-a\n")
    // A note quoting a credential is shown redacted: no copy, neither redacted nor raw.
    expect(noteDiff(note.replace("+b", `+token: ghp_${"A1b2C3d4E5".repeat(4)}`))).toBeNull()
  })

  test("a running fix covers its findings; a pull request covers only what it fixed", () => {
    const fixes = [
      reportFix({ id: "x3", scope: "all", findingIds: ["f3", "f4"], status: "running", pull: null, outcomes: [] }),
      reportFix({
        id: "x2",
        scope: "all",
        findingIds: ["f1", "f2", "f5"],
        outcomes: [
          { findingId: "f1", status: "fixed", note: "Done." },
          { findingId: "f2", status: "human", note: "Pick a policy." },
          { findingId: "f5", status: "failed", note: "Did not apply." },
        ],
      }),
      reportFix({ id: "x1", findingIds: ["f6"], status: "failed", error: "GitHub refused access", pull: null, outcomes: [] }),
    ]
    expect([...coveredFindings(fixes)].sort()).toEqual(["f1", "f3", "f4"])

    const states = findingFixStates(fixes)
    expect(states.get("f3")).toEqual({ kind: "fixing" })
    expect(states.get("f1")).toMatchObject({ kind: "fixed", pull: { number: 31 } })
    expect(states.get("f2")).toEqual({ kind: "outcome", status: "human", note: "Pick a policy." })
    expect(states.get("f5")).toEqual({ kind: "outcome", status: "failed", note: "Did not apply." })
    expect(states.get("f6")).toEqual({ kind: "error", error: "GitHub refused access" })
    expect(states.has("f7")).toBe(false)
    expect(outcomeCounts(fixes[1]!)).toEqual({ fixed: 1, human: 1, "not-a-problem": 0, failed: 1 })
  })

  test("a newer fix of the same finding wins, but a pull request that fixed it still counts", () => {
    const fixes = [
      reportFix({ id: "x2", outcomes: [{ findingId: "f1", status: "failed", note: "Did not apply." }], pull: null }),
      reportFix({ id: "x1" }),
    ]
    expect(findingFixStates(fixes).get("f1")).toMatchObject({ kind: "fixed" })
    expect(coveredFindings(fixes).has("f1")).toBe(true)

    const retried = [reportFix({ id: "x2", status: "queued", pull: null, outcomes: [] }), reportFix({ id: "x1", outcomes: [{ findingId: "f1", status: "failed", note: "" }], pull: null })]
    expect(findingFixStates(retried).get("f1")).toEqual({ kind: "fixing" })
  })
})
