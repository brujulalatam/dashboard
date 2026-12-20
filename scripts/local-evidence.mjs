import { createHash } from "node:crypto"
import { crc32 } from "node:zlib"
const { publicLedger } = await import(new URL("public-ledger.mjs", import.meta.url))
const { canonical } = await import(new URL("../src/lib/evidence.ts", import.meta.url))
const { sandboxContract } = await import(new URL("../src/lib/escrow-demo.ts", import.meta.url))
const hash = (value) => createHash("sha256").update(value).digest("hex")

// One stored entry with the fixed timestamp and flags of brujula-evidence/1.
function archive(content) {
  const name = Buffer.from("output.json")
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(0x800, 6)
  local.writeUInt16LE(33, 12)
  local.writeUInt32LE(crc32(content), 14)
  local.writeUInt32LE(content.length, 18)
  local.writeUInt32LE(content.length, 22)
  local.writeUInt16LE(name.length, 26)
  const directory = Buffer.alloc(46)
  directory.writeUInt32LE(0x02014b50)
  directory.writeUInt16LE(20, 4)
  local.copy(directory, 6, 4)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(directory.length + name.length, 12)
  end.writeUInt32LE(local.length + name.length + content.length, 16)
  return Buffer.concat([local, name, content, directory, name, end])
}
export function deliver(id, agent, output, created = new Date().toISOString(), escrowId = sandboxContract) {
  const content = Buffer.from(output)
  const zip = archive(content)
  const json = canonical({
    format: "brujula-evidence/1",
    network: "testnet",
    escrow_contract: escrowId,
    task_id: id,
    agent: { handle: agent.handle, delivery_key: agent.delivery_key },
    created_at: created,
    deliverable: {
      sha256: hash(zip),
      size: zip.length,
      files: [{ path: "output.json", sha256: hash(content), size: content.length }],
    },
    tests: [{ name: "output_nonempty", passed: content.length > 0, detail: content.length + " bytes" }],
    verdict: content.length ? "passed" : "failed",
  })
  return { handle: agent.handle, output, json, zip: zip.toString("base64"), evidence_hash: hash(json) }
}

export function evidenceLedger(agents, registry) {
  const agent = agents.find((a) => a.handle === "research-agent")
  const id = "v2-000000000000000000000004"
  const sample = deliver(
    id,
    agent,
    JSON.stringify({ demo: true, result: "Brújula · Open data research" }),
    "2026-12-20T00:00:00.000Z",
  )
  return {
    ...publicLedger(agents, registry, sample, deliver),
    sample: { json: sample.json, zip: sample.zip },
  }
}
