// Loopback-only test fixture. Sessions and challenges live only in this process.
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto"

import { Keypair, StrKey } from "@stellar/stellar-sdk"

const rows = JSON.parse(readFileSync(new URL("catalogue.json", import.meta.url), "utf8"))
const host = "127.0.0.1"
const origin = "http://127.0.0.1:3010"
const api = "http://127.0.0.1:5058"
const secret = randomBytes(48).toString("hex")
const pending = new Map()
const sessions = new Map()
const profiles = new Map()
const CODES = {
  401: "wallet_session_required",
  403: "wallet_signature_invalid",
  404: "route_not_found",
  409: "contract_refused",
  413: "body_too_large",
}
const seconds = () => Math.floor(Date.now() / 1000)
const iso = (t) => new Date(t * 1000).toISOString().replace(".000Z", "Z")
const encode = (data) => Buffer.from(JSON.stringify(data)).toString("base64url")

function challenge(key) {
  const now = seconds()
  const nonce = randomBytes(32).toString("hex")
  const message = [
    new URL(origin).host + " wants you to sign in with your Stellar account:",
    key,
    "",
    "Audience: " + origin,
    "Network: testnet",
    "Nonce: " + nonce,
    "Issued At: " + iso(now),
    "Expiration Time: " + iso(now + 300),
  ].join("\n")
  pending.set(message, { key, expires: now + 300 })
  return {
    message,
    nonce,
    audience: origin,
    network: "testnet",
    issued_at: now,
    expires_at: now + 300,
    expires_in: 300,
  }
}
function issue(sub) {
  const iat = seconds()
  const exp = iat + 3600
  const payload = encode({ alg: "HS256", typ: "JWT" }) + "." + encode({ sub, iat, exp, jti: randomUUID() })
  const token = payload + "." + createHmac("sha256", secret).update(payload).digest("base64url")
  sessions.set(token, { key: sub, expires: exp })
  return { token, expires_in: 3600, token_type: "Bearer" }
}

// Public demo identifiers only. No accounts are funded or registered.
const address = (n) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n))
const registry = StrKey.encodeContract(Buffer.alloc(32, 80))
const usdc = (units) => (Number(units) / 1e7).toFixed(7).replace(/\.?0+$/, "")
const agents = rows.map(
  ([handle, , , , capabilities, max_price, completed, refunded, disputed, active], i) => ({
    handle,
    capabilities,
    max_price_usdc: usdc(max_price),
    active,
    owner: address(1 + i),
    payout: address(21 + i),
    delivery_key: address(41 + i),
    arbiters: [address(61), address(62 + i)],
    reputation: { completed, refunded, disputed },
  }),
)
const { simulator } = await import(new URL("local-escrow.mjs", import.meta.url))
const { evidenceLedger } = await import(new URL("local-evidence.mjs", import.meta.url))
const ledger = evidenceLedger(agents, registry)
const escrow = simulator(agents, ledger)
const server = createServer(async (req, res) => {
  const json = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" })
    res.end(JSON.stringify(body))
  }
  /** The form of every answer of the API. */
  const send = (status, data = null, code = status < 400 ? "ok" : (CODES[status] ?? "invalid_input")) =>
    json(status, { status, message: status < 400 ? "OK" : "Local identity and catalogue demo only", code, data })
  if (req.headers.host !== new URL(api).host || (req.headers.origin && req.headers.origin !== origin))
    return send(403)
  res.setHeader("Access-Control-Allow-Origin", origin)
  res.setHeader("Access-Control-Allow-Headers", "authorization,content-type")
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS")
  if (req.method === "OPTIONS") return send(204)
  for (const entries of [pending, sessions])
    for (const [k, v] of entries) if (v.expires <= seconds()) entries.delete(k)
  try {
    const url = new URL(req.url, api)
    const route = req.method + " " + url.pathname
    let raw = ""
    for await (const chunk of req) {
      raw += chunk
      if (raw.length > 131072) return send(413)
    }
    const body = JSON.parse(raw || "{}")
    if (route === "POST /rpc") return json(200, ledger.rpc(body))
    if (route === "GET /sample-evidence") return json(200, ledger.sample)
    if (route === "POST /api/v2/sessions/challenges") {
      if (!body.wallet || !StrKey.isValidEd25519PublicKey(body.wallet) || body.audience !== origin) return send(400)
      return send(200, challenge(body.wallet))
    }
    if (route === "DELETE /api/v2/sessions/current") return send(200)
    if (route === "POST /api/v2/sessions") {
      const { wallet: publicKey, message, signature } = body
      const item = pending.get(message)
      if (!item || item.key !== publicKey || item.expires <= seconds()) return send(401)
      const bytes = Buffer.from(signature, /^[a-f0-9]{128}$/i.test(signature) ? "hex" : "base64")
      const digest = createHash("sha256")
        .update("Stellar Signed Message:\n" + message)
        .digest()
      if (bytes.length !== 64 || !Keypair.fromPublicKey(publicKey).verify(digest, bytes)) return send(403)
      pending.delete(message)
      return send(201, issue(publicKey))
    }
    if (route === "GET /.well-known/agent-card.json") {
      const skills = rows.map(([id, name, es, en, tags]) => ({
        id,
        name,
        description: url.searchParams.get("lang") === "en" ? en : es,
        tags,
      }))
      return json(200, { name: "Brújula", skills })
    }
    if (route === "GET /api/v2/escrows/config") return send(200, { network: "testnet", registry_contract: registry })
    if (route === "GET /api/v2/agents") {
      const offset = Number(url.searchParams.get("offset") || 0)
      const limit = Math.min(50, Number(url.searchParams.get("limit") || 20))
      return send(200, { items: agents.slice(offset, offset + limit), total: agents.length, limit, offset })
    }
    if (route.startsWith("GET /api/v2/agents/")) {
      const record = agents.find((a) => a.handle === url.pathname.split("/").pop())
      return record ? send(200, { ...record, events: [] }) : send(404, null, "agent_not_found")
    }
    if (url.pathname.startsWith("/api/v2/escrows") || url.pathname === "/api/v2/transactions") {
      const session = sessions.get(req.headers.authorization?.replace(/^Bearer /, ""))
      if (!session || session.expires <= seconds()) return send(401)
      return escrow(session.key, req.method, url.pathname, body, send, res)
    }
    if (route === "GET /api/v2/profiles/me" || route === "PUT /api/v2/profiles/me") {
      const session = sessions.get(req.headers.authorization?.replace(/^Bearer /, ""))
      if (!session || session.expires <= seconds()) return send(401)
      const key = session.key
      if (req.method === "PUT") profiles.set(key, { display_name: body.display_name, email: body.email })
      return send(200, {
        wallet: key,
        created_at: null,
        role: "client",
        registered: profiles.has(key),
        display_name: "",
        email: "",
        ...profiles.get(key),
      })
    }
    return send(404)
  } catch {
    return send(400)
  }
})
Object.assign(process.env, {
  ASTRO_TELEMETRY_DISABLED: "1",
  PUBLIC_LOCAL_IDENTITY: "1",
  PUBLIC_APP_URL: origin,
  PUBLIC_STELLAR_NETWORK: "TESTNET",
  PUBLIC_MARKETPLACE_URL: api,
  API_INTERNAL_URL: api,
  PUBLIC_MCP_META_URL: api,
  PUBLIC_HORIZON_URL: api,
  PUBLIC_COSMOS_API: api,
  PUBLIC_COSMOS_APP_ID: "",
  SESSION_TOKEN_SECRET: secret,
})
const { dev } = await import("astro")
server.listen(5058, host, async () => {
  try {
    const dashboard = await dev({ server: { host, port: 3010 }, vite: { server: { strictPort: true } } })
    for (const signal of ["SIGTERM", "SIGINT"])
      process.once(signal, async () => {
        server.close()
        await dashboard.stop()
      })
  } catch (error) {
    server.close()
    throw error
  }
})
