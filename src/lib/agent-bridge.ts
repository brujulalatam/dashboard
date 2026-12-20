const task = "v2-[a-f0-9]{24}"
const agent = "[a-z0-9-]{1,32}"
const escrow = "/api/v2/escrows/"
const evidence = new RegExp("^" + escrow + task + "/evidence/" + agent + "(/zip)?$")
const action = new RegExp("^" + escrow + task + "/(build|execute)$")
const origin = "http://127.0.0.1:3012"
export function destination(method: string, path: string, query: URLSearchParams) {
  const get = method === "GET"
  const post = method === "POST"
  const card = get && path === "/.well-known/agent-card.json"
  const target = new URL(card ? "https://mcp.agentbrujula.com" : "https://api.agentbrujula.com")
  if (get && path === "/api/auth/sep53-challenge") {
    const pub = query.get("public_key") ?? ""
    if (!/^G[A-Z2-7]{55}$/.test(pub) || query.get("audience") !== origin) return null
    target.search = new URLSearchParams({ public_key: pub, audience: origin }).toString()
  } else if (get && path === "/api/v2/agents") {
    const start = query.get("start") ?? "0"
    if (!/^\d{1,6}$/.test(start)) return null
    target.search = new URLSearchParams({ start, limit: "50" }).toString()
  } else if (
    !card &&
    !(
      get &&
      (path === "/api/v2/config" || /^\/api\/v2\/agents\/[a-z0-9-]{1,32}$/.test(path) || evidence.test(path))
    ) &&
    !(post && (path === "/api/auth/session" || path === escrow + "build-create" || action.test(path)))
  )
    return null
  target.pathname = path
  return target
}
