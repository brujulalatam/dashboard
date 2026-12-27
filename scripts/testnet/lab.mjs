import { createServer } from "node:http"
import { readFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { createHash } from "node:crypto"
import { StrKey } from "@stellar/stellar-sdk"
const { dir, keys } = await import(new URL("keys.mjs", import.meta.url))
const { registry, escrow, read, preflight, transaction, server, call, submit } = await import(
  new URL("network.mjs", import.meta.url)
)
const { deliver } = await import(new URL("../local-evidence.mjs", import.meta.url))
const { units } = await import(new URL("../../src/lib/escrow-demo.ts", import.meta.url))
const state = join(dir, "setup.json")
const handles = existsSync(state) ? JSON.parse(readFileSync(state, "utf8")).agents : []
const roles = handles?.length ? keys() : {}
const agents = new Map((handles ?? []).map((h, i) => [h, i ? roles.second : roles.delivery]))
let ready
async function check() {
  if (!agents.size) throw Error("Run npm run testnet:setup")
  ready ??= preflight().catch((e) => {
    ready = undefined
    throw e
  })
  await ready
}
async function agent(handle) {
  if (!agents.has(handle)) throw Error("Unknown agent")
  const [row, reputation] = await Promise.all([
    read(registry, "agent", { handle }),
    read(registry, "reputation", { handle }),
  ])
  if (row.delivery_key !== agents.get(handle).publicKey() || row.owner !== roles.owner.publicKey())
    throw Error("Unexpected agent")
  const { max_price, ...record } = row
  return { ...record, max_price_usdc: (Number(max_price) / 1e7).toFixed(7), reputation }
}
async function build({ source, task_id, terms, action, reason }) {
  if (!StrKey.isValidEd25519PublicKey(source) || !/^v2-[a-f0-9]{24}$/.test(task_id))
    throw Error("Invalid account or task")
  const params = { task_id }
  if (terms) {
    if (
      ![1, 2].includes(terms.shares.length) ||
      terms.arbiter !== roles.arbiter.publicKey() ||
      ![terms.deadline_seconds, terms.review_window_seconds].every((n) =>
        [1, 6, 24, 48, 72].includes(n / 3600),
      )
    )
      throw Error("Invalid terms")
    action = "create_escrow"
    Object.assign(params, {
      client: source,
      arbiter: terms.arbiter,
      deadline: BigInt(Math.floor(Date.now() / 1000) + terms.deadline_seconds),
      review_window: BigInt(terms.review_window_seconds),
      shares: terms.shares.map(({ handle, amount_usdc }) => {
        const amount = units(amount_usdc)
        if (!agents.has(handle) || amount < 1n || amount > 1000000n) throw Error("Invalid share")
        return { handle, amount }
      }),
    })
  } else if (action === "reject" && /^[a-f0-9]{64}$/.test(reason)) params.reason = Buffer.from(reason, "hex")
  else if (
    ![
      "approve",
      "refund_expired",
      "settle_team",
      "release_after_review",
      "split_after_arbitration_timeout",
    ].includes(action)
  )
    throw Error("Unknown action")
  const tx = transaction(await server.getAccount(source), call(escrow, action, params))
  const prepared = await server.prepareTransaction(tx)
  return { xdr: prepared.toXDR(), deadline: Number(params.deadline ?? 0) }
}
const running = new Set()
async function execute({ task_id, nonce, task }) {
  if (
    typeof task !== "string" ||
    !task.trim() ||
    task.length > 20000 ||
    !/^[-a-f0-9]{36}$/.test(nonce) ||
    task_id !==
      "v2-" +
        createHash("sha256")
          .update(nonce + task)
          .digest("hex")
          .slice(0, 24) ||
    running.has(task_id)
  )
    throw Error("Invalid task")
  running.add(task_id)
  try {
    const order = await read(escrow, "escrow", { task_id })
    const words = task.trim().split(/\s+/u)
    const results = []
    for (const p of order.payees) {
      const key = agents.get(p.handle)
      if (!key || p.owner !== roles.owner.publicKey()) throw Error("Unknown payee")
      const output =
        key === roles.delivery
          ? { words: words.length, characters: Array.from(task).length }
          : { unique_words: new Set(words.map((w) => w.toLowerCase())).size, lines: task.split("\n").length }
      const evidence = deliver(
        task_id,
        { handle: p.handle, delivery_key: key.publicKey() },
        JSON.stringify(output),
        new Date(Number(order.funded_at) * 1000).toISOString(),
        escrow,
      )
      if (!p.evidence) {
        if (order.status[0] !== "Funded") throw Error("Closed")
        const tx = await server.prepareTransaction(
          transaction(
            await server.getAccount(key.publicKey()),
            call(escrow, "submit", {
              task_id,
              handle: p.handle,
              evidence_hash: Buffer.from(evidence.evidence_hash, "hex"),
            }),
          ),
        )
        tx.sign(key)
        await submit(tx)
      } else if (Buffer.from(p.evidence).toString("hex") !== evidence.evidence_hash)
        throw Error("Evidence mismatch")
      results.push(evidence)
    }
    return results
  } finally {
    running.delete(task_id)
  }
}
export async function startLab(origin) {
  const api = createServer(async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" })
      res.end(JSON.stringify(data, (_, v) => (typeof v === "bigint" ? String(v) : v)))
    }
    /** What the API would answer, in its form. */
    const answer = (data) => send(200, { status: 200, message: "OK", code: "ok", data })
    if (req.headers.host !== "127.0.0.1:5059" || req.headers.origin !== origin) return send(403, {})
    res.setHeader("Access-Control-Allow-Origin", origin)
    res.setHeader("Access-Control-Allow-Methods", "GET, POST")
    res.setHeader("Access-Control-Allow-Headers", "Content-Type")
    if (req.method === "OPTIONS") return send(204)
    try {
      const url = new URL(req.url, origin)
      const path = url.pathname
      await check()
      if (req.method === "GET") {
        if (path === "/.well-known/agent-card.json") {
          const en = url.searchParams.get("lang") === "en"
          return send(200, {
            name: "Brújula",
            skills: handles.map((id, i) => ({
              id,
              name: i ? (en ? "Vocabulary" : "Vocabulario") : en ? "Word count" : "Conteo de palabras",
              description: en
                ? i
                  ? "Counts unique words and lines locally."
                  : "Counts words and characters locally."
                : i
                  ? "Cuenta palabras únicas y líneas en tu equipo."
                  : "Cuenta palabras y caracteres en tu equipo.",
              tags: ["writing", "Testnet"],
            })),
          })
        }
        if (path === "/api/v2/escrows/config") return answer({ network: "testnet", registry_contract: registry })
        if (path === "/api/v2/agents") {
          const items = await Promise.all(handles.map(agent))
          return answer({ items, total: items.length, limit: 50, offset: 0 })
        }
        if (path.startsWith("/api/v2/agents/"))
          return answer({ ...(await agent(path.split("/").pop())), events: [] })
      }
      if (req.method === "POST" && req.headers["content-type"] === "application/json") {
        let body = ""
        req.setEncoding("utf8")
        for await (const piece of req) {
          body += piece
          if (body.length > 128000) return send(413, {})
        }
        if (path === "/build") return send(200, await build(JSON.parse(body)))
        if (path === "/execute") return send(200, await execute(JSON.parse(body)))
      }
      send(404, {})
    } catch (e) {
      console.warn("Testnet lab", e.message.slice(0, 180))
      send(400, {})
    }
  })
  await new Promise((resolve, reject) => api.once("error", reject).listen(5059, "127.0.0.1", resolve))
  return api
}
