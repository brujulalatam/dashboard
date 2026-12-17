import {
  anchorContractUrl,
  anchorTxUrl,
  avatarUrl,
  categoryKey,
  findingUrl,
  githubLink,
  groupBySeverity,
  severityCounts,
  shortId,
  pullSummary,
  sortBySeverity,
  stepKey,
} from "@/lib/code-review-format"
import { FINDING, pullStatus, report } from "@/test/code-review-fixtures"

describe("code review formatting", () => {
  test("findings sort and group from critical to nit", () => {
    const findings = [
      { ...FINDING, id: "a", severity: "nit" as const },
      { ...FINDING, id: "b", severity: "critical" as const },
      { ...FINDING, id: "c", severity: "nit" as const },
    ]
    expect(sortBySeverity(findings).map((finding) => finding.id)).toEqual(["b", "a", "c"])
    expect(severityCounts(findings)).toEqual([
      { severity: "critical", count: 1 },
      { severity: "nit", count: 2 },
    ])
    expect(groupBySeverity(findings).map((group) => group.severity)).toEqual(["critical", "nit"])
  })

  test("a finding links to its lines at the reviewed commit", () => {
    const current = report()
    expect(findingUrl({ htmlUrl: "https://github.com/o/r" }, current, FINDING)).toBe(
      `https://github.com/o/r/blob/${current.sha}/src/lib/session.ts#L10-L14`,
    )
    expect(findingUrl({ htmlUrl: "https://github.com/o/r" }, { sha: null, branch: "feature/x y" }, { ...FINDING, endLine: 10 })).toBe(
      "https://github.com/o/r/blob/feature/x%20y/src/lib/session.ts#L10",
    )
  })

  test("anchor links go to stellar.expert only", () => {
    const anchor = report().anchor!
    expect(anchorTxUrl(anchor)).toBe(`https://stellar.expert/explorer/testnet/tx/${"a".repeat(64)}`)
    expect(anchorContractUrl(anchor)).toBe(`https://stellar.expert/explorer/testnet/contract/C${"A".repeat(55)}`)
    expect(anchorTxUrl({ ...anchor, txHash: null, txUrl: "https://evil.example/tx/1" })).toBeNull()
    expect(anchorTxUrl({ ...anchor, network: "public" })).toContain("/explorer/public/tx/")
  })

  test("only GitHub links and avatars are rendered", () => {
    expect(githubLink("https://github.com/o/r")).toBe("https://github.com/o/r")
    expect(githubLink("https://evil.example/o/r")).toBeNull()
    expect(githubLink("javascript:alert(1)")).toBeNull()
    expect(avatarUrl("https://avatars.githubusercontent.com/u/7?v=4", 40)).toBe("https://avatars.githubusercontent.com/u/7?v=4&s=40")
    expect(avatarUrl("https://evil.example/a.png")).toBeNull()
  })

  test("shortId keeps both ends", () => {
    expect(shortId("CC44GGABCDEFL3RN")).toBe("CC44…L3RN")
    expect(shortId("short")).toBe("short")
  })

  test("open strings from the API keep a label only when one exists", () => {
    expect(categoryKey("security")).toBe("cr.category.security")
    expect(categoryKey("licensing")).toBeNull()
    expect(stepKey("synthesis")).toBe("cr.progress.synthesis")
    expect(stepKey("warming-up")).toBeNull()
  })

  test("a pull request status reads most urgent first", () => {
    expect(pullSummary(null)).toBeNull()

    const reviewed = pullSummary(pullStatus())!
    expect(reviewed.label).toBe("cr.pull.verdict.request_changes")
    expect(reviewed.outdated).toBe(true)
    expect(reviewed.severities).toEqual(["major", "major", "minor"])
    expect(reviewed.commentUrl).toContain("#issuecomment-99")

    expect(pullSummary(pullStatus({ reviewingSha: "bbbbbbb" }))!.label).toBe("cr.pull.reviewing")
    expect(pullSummary(pullStatus({ reviewingSha: "bbbbbbb" }))!.outdated).toBe(false)
    expect(pullSummary(pullStatus({ paused: true }))!.label).toBe("cr.pull.paused")
    expect(pullSummary(pullStatus({ review: { sha: "bbbbbbb", at: "x", verdict: "approve", error: "boom" } }))!.label).toBe("cr.pull.failed")
    expect(pullSummary(pullStatus({ review: null }))!.label).toBeNull()
    expect(pullSummary(pullStatus({ commentUrl: "https://evil.example/x" }))!.commentUrl).toBeNull()
  })
})
