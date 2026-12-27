const task = "v2-[a-f0-9]{24}"
const agent = "[a-z0-9-]{1,32}"
const escrow = "/api/v2/escrows/"
const evidence = new RegExp("^" + escrow + task + "/evidence/" + agent + "(/package)?$")
const action = new RegExp("^" + escrow + task + "/(transactions|execute)$")
export function destination(method: string, path: string, query: URLSearchParams) {
  const get = method === "GET"
  const post = method === "POST"
  const card = get && path === "/.well-known/agent-card.json"
  const target = new URL(card ? "https://mcp.agentbrujula.com" : "https://api.agentbrujula.com")
  if (get && path === "/api/v2/agents") {
    const offset = query.get("offset") ?? "0"
    if (!/^\d{1,6}$/.test(offset)) return null
    target.search = new URLSearchParams({ limit: "50", offset }).toString()
  } else if (
    !card &&
    !(
      get &&
      (path === "/api/v2/escrows/config" || /^\/api\/v2\/agents\/[a-z0-9-]{1,32}$/.test(path) || evidence.test(path))
    ) &&
    !(post && (["/api/v2/sessions/challenges", "/api/v2/sessions", "/api/v2/escrows"].includes(path) || action.test(path)))
  )
    return null
  target.pathname = path
  return target
}
