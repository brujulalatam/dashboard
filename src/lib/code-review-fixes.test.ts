// @vitest-environment node

/** Where each finding stands with its fixes, and what "fix all" would take. */

import { coveredFindings, findingFixStates, isBlockNote, noteDiff, outcomeCounts, preparedDiff } from "@/lib/code-review-fixes"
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
    expect(states.get("f3")).toEqual({ kind: "fixing", choice: null })
    expect(states.get("f1")).toMatchObject({ kind: "fixed", pull: { number: 31 } })
    expect(states.get("f2")).toEqual({ kind: "outcome", fixId: "x2", status: "human", note: "Pick a policy.", options: [], change: null })
    expect(states.get("f5")).toEqual({ kind: "outcome", fixId: "x2", status: "failed", note: "Did not apply.", options: [], change: null })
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
    expect(findingFixStates(retried).get("f1")).toEqual({ kind: "fixing", choice: null })
  })

  test("a finding left to a person carries its options and its prepared change", () => {
    const options = [
      { title: "Pin by digest", detail: "Exact, but needs updates by hand." },
      { title: "Pin by tag", detail: "" },
      { title: " ", detail: "A blank title is dropped." },
      { title: "Fourth", detail: "Only three are offered." },
      { title: "Fifth", detail: "" },
    ]
    const change = { diff: "--- a/Dockerfile\n+++ b/Dockerfile\n@@ -1 +1 @@\n-FROM node:22\n+FROM node:22@sha256:abc", edits: [{ path: "Dockerfile", find: "FROM node:22", replace: "FROM node:22@sha256:abc" }] }
    const fixes = [
      reportFix({
        id: "x1",
        findingIds: ["f1", "f2", "f3"],
        pull: null,
        outcomes: [
          { findingId: "f1", status: "human", note: "A person decides.", options, change },
          // Options and changes only count for a finding left to a person.
          { findingId: "f2", status: "failed", note: "", options, change },
          { findingId: "f3", status: "human", note: "", change: { diff: "", edits: [] } },
        ],
      }),
    ]
    const states = findingFixStates(fixes)
    expect(states.get("f1")).toEqual({
      kind: "outcome",
      fixId: "x1",
      status: "human",
      note: "A person decides.",
      options: [
        { ...options[0], number: 1 },
        { ...options[1], number: 2 },
        { ...options[3], number: 4 },
      ],
      change,
    })
    expect(states.get("f2")).toMatchObject({ options: [], change: null })
    expect(states.get("f3")).toMatchObject({ options: [], change: null })

    expect(preparedDiff(change)).toBe(`${change.diff}\n`)
    expect(preparedDiff({ ...change, diff: `${change.diff}\n+ENV TOKEN=ghp_${"A1b2C3d4E5".repeat(4)}` })).toBeNull()
  })

  test("a running fix of a picked option or change says what it applies", () => {
    const option = reportFix({
      id: "x2",
      findingIds: ["f1"],
      status: "running",
      pull: null,
      outcomes: [],
      choice: { kind: "option", number: 2, title: "Pin by tag", detail: "Simpler." },
    })
    const apply = reportFix({
      id: "x3",
      findingIds: ["f2"],
      status: "queued",
      pull: null,
      outcomes: [],
      choice: { kind: "apply", fromFix: "x1", diff: "-a\n+b\n", edits: [{ path: "Dockerfile", find: "a", replace: "b" }] },
    })
    const states = findingFixStates([apply, option])
    expect(states.get("f1")).toEqual({ kind: "fixing", choice: { kind: "option", number: 2, title: "Pin by tag" } })
    expect(states.get("f2")).toEqual({ kind: "fixing", choice: { kind: "apply" } })
  })
})
