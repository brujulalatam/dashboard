// @vitest-environment node
import { describe, it, expect } from "vitest"
import { canonical, parseEvidence, decodeZip, inspectEvidence, sha256 } from "@/lib/evidence"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"

const fixture = JSON.parse(
  readFileSync(new URL("../../scripts/sample-evidence.json", import.meta.url), "utf8"),
)
const evidence = parseEvidence(fixture.json)
const zip = decodeZip(fixture.zip)
const anchor = createHash("sha256").update(fixture.json).digest("hex")

describe("Escrow V2 evidence", () => {
  it("sorts nested keys, preserves unicode and ignores JSON formatting", async () => {
    expect(canonical({ z: [{ z: false, a: "Brújula" }], a: 1 })).toBe(
      '{"a":1,"z":[{"a":"Brújula","z":false}]}',
    )
    const d = parseEvidence(JSON.stringify(evidence, null, 2))
    expect(await inspectEvidence(d, anchor, zip)).toMatchObject({ matches: true, files: true, archive: true })
  })
  it("distinguishes document-only checks from full comparisons", async () => {
    expect(await inspectEvidence(evidence, anchor)).toMatchObject({
      matches: true,
      files: undefined,
      archive: undefined,
    })
  })
  it("rejects a changed ZIP and truncated archives", async () => {
    const modified = zip.slice()
    modified[42] ^= 1
    for (const input of [modified, zip.slice(0, 12)])
      expect(await inspectEvidence(evidence, anchor, input)).toMatchObject({
        matches: false,
        documentMatches: true,
        files: false,
        archive: false,
      })
  })
  it("rejects a different commitment or a changed document", async () => {
    expect((await inspectEvidence(evidence, "0".repeat(64), zip)).matches).toBe(false)
    expect((await inspectEvidence({ ...evidence, task_id: "other" }, anchor, zip)).matches).toBe(false)
  })
  it("rejects an inconsistent verdict even if anchored", async () => {
    const d = { ...evidence, tests: [] }
    const hash = await sha256(new TextEncoder().encode(canonical(d)))
    expect(await inspectEvidence(d, hash, zip)).toMatchObject({ verdict: false, matches: false })
  })
  it("checks file hashes independently of the archive hash", async () => {
    const d = structuredClone(evidence)
    d.deliverable.files[0].sha256 = "0".repeat(64)
    const hash = await sha256(new TextEncoder().encode(canonical(d)))
    expect(await inspectEvidence(d, hash, zip)).toMatchObject({ archive: true, files: false, matches: false })
  })
  it("rejects traversal paths, duplicate entries and unknown versions", () => {
    const d = structuredClone(evidence)
    d.deliverable.files.push(d.deliverable.files[0])
    expect(() => parseEvidence(JSON.stringify(d))).toThrow()
    expect(() => parseEvidence(fixture.json.replace("output.json", "../output.json"))).toThrow()
    expect(() => parseEvidence(fixture.json.replace("brujula-evidence/1", "brujula-evidence/2"))).toThrow()
  })
})
