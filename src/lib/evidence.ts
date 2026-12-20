export type ManifestEntry = { path: string; size: number; sha256: string }
export type Evidence = {
  format: "brujula-evidence/1"
  network: string
  escrow_contract: string
  task_id: string
  agent: { handle: string; delivery_key: string }
  deliverable: { sha256: string; size: number; files: ManifestEntry[] }
  tests: { name: string; passed: boolean; detail: string }[]
  verdict: "passed" | "failed"
  created_at: string
}
export interface PackageData {
  json: string
  zip: string
}

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]"
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>
    return (
      "{" +
      Object.keys(obj)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(obj[k]))
        .join(",") +
      "}"
    )
  }
  return JSON.stringify(value)
}
const hashPattern = /^[0-9a-f]{64}$/
const keys = (v: object, names: string) => Object.keys(v).sort().join(" ") === names
function validSize(size: number) {
  return Number.isSafeInteger(size) && size >= 0
}
function safePath(s: string) {
  return (
    typeof s === "string" &&
    /^[\x20-\x7e]{1,255}$/.test(s) &&
    !s.includes("\\") &&
    !s.split("/").some((p) => !p || p === "." || p === "..")
  )
}
export function parseEvidence(json: string): Evidence {
  const d: Evidence = JSON.parse(json)
  const z = d.deliverable
  if (
    !keys(d, "agent created_at deliverable escrow_contract format network task_id tests verdict") ||
    d.format !== "brujula-evidence/1" ||
    !["testnet", "public"].includes(d.network) ||
    !/^C[A-Z2-7]{55}$/.test(d.escrow_contract) ||
    typeof d.task_id !== "string" ||
    !d.task_id.length ||
    d.task_id.length > 64 ||
    !keys(d.agent, "delivery_key handle") ||
    !/^G[A-Z2-7]{55}$/.test(d.agent.delivery_key) ||
    typeof d.agent.handle !== "string" ||
    !d.agent.handle ||
    !keys(z, "files sha256 size") ||
    !validSize(z.size) ||
    !hashPattern.test(z.sha256) ||
    !Array.isArray(z.files) ||
    !z.files.every(
      (f, i) =>
        keys(f, "path sha256 size") &&
        safePath(f.path) &&
        validSize(f.size) &&
        hashPattern.test(f.sha256) &&
        (!i || z.files[i - 1].path < f.path),
    ) ||
    !Array.isArray(d.tests) ||
    !d.tests.every(
      (t) =>
        keys(t, "detail name passed") &&
        typeof t.name === "string" &&
        t.name &&
        typeof t.detail === "string" &&
        typeof t.passed === "boolean",
    ) ||
    !["passed", "failed"].includes(d.verdict) ||
    typeof d.created_at !== "string" ||
    !Number.isFinite(Date.parse(d.created_at))
  )
    throw Error("Invalid evidence")
  return d
}
export function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}
export async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)))
}
export function decodeZip(zip: string) {
  return Uint8Array.from(atob(zip), (c) => c.charCodeAt(0))
}

// The v1 format is a sorted, stored ZIP. Never extract, inflate or execute supplied data.
async function checkFiles(bytes: Uint8Array<ArrayBuffer>, files: ManifestEntry[]) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const short = (n: number) => v.getUint16(n, true)
  const long = (n: number) => v.getUint32(n, true)
  const end = bytes.length - 22
  if (
    end < 0 ||
    long(end) !== 0x06054b50 ||
    short(end + 8) !== files.length ||
    short(end + 10) !== files.length ||
    short(end + 20)
  )
    return false
  let local = 0
  const start = long(end + 16)
  let central = start
  if (start + long(end + 12) !== end) return false
  for (const f of files) {
    const n = f.path.length
    if (
      central + 46 + n > end ||
      local + 30 + n + f.size > start ||
      long(local) !== 0x04034b50 ||
      long(central) !== 0x02014b50 ||
      long(central + 42) !== local ||
      short(local + 8) ||
      short(central + 10) ||
      short(local + 28) ||
      short(central + 30) ||
      short(central + 32) ||
      short(local + 26) !== n ||
      short(central + 28) !== n ||
      long(local + 18) !== f.size ||
      long(local + 22) !== f.size ||
      long(central + 20) !== f.size ||
      long(central + 24) !== f.size
    )
      return false
    const path = (i: number) => new TextDecoder().decode(bytes.subarray(i, i + n))
    if (path(local + 30) !== f.path || path(central + 46) !== f.path) return false
    local += 30 + n
    if ((await sha256(bytes.subarray(local, local + f.size))) !== f.sha256) return false
    local += f.size
    central += 46 + n
  }
  return local === start && central === end
}

export async function inspectEvidence(d: Evidence, anchor: string, zip?: Uint8Array<ArrayBuffer>) {
  const computed = await sha256(new TextEncoder().encode(canonical(d)))
  const zipHash = zip ? await sha256(zip) : undefined
  const verdict = d.verdict === (d.tests.length && d.tests.every((t) => t.passed) ? "passed" : "failed")
  const archive = zip ? zipHash === d.deliverable.sha256 && zip.length === d.deliverable.size : undefined
  const files = zip ? await checkFiles(zip, d.deliverable.files) : undefined
  return {
    documentMatches: computed === anchor,
    computed,
    zipHash,
    verdict,
    archive,
    files,
    matches: computed === anchor && verdict && archive !== false && files !== false,
  }
}
