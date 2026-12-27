// @vitest-environment node
import { afterEach, it, expect, vi } from "vitest"
import { Networks } from "@stellar/stellar-sdk"
import { destination } from "@/lib/agent-bridge"
import {
  remoteBuild,
  remoteExecute,
  forgetRemote,
  completed,
  verifyDeployment,
  extractOutput,
} from "@/lib/remote-agents"
import { contract, readEntries } from "@/lib/evidence-rpc"
import { registry } from "@/lib/public-activity"
import { decodeZip } from "@/lib/evidence"
import { events, ok } from "@/test/answers"
import fixture from "@/test/remote-evidence.json"
vi.mock("@/lib/local-demo", () => ({ realAgents: true, localDemo: false }))
vi.mock("@/lib/env", () => ({
  MARKETPLACE_URL: "http://127.0.0.1:3012/api/agents-bridge",
  STELLAR_NETWORK: "TESTNET",
}))
vi.mock("@/lib/evidence-rpc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/evidence-rpc")>()),
  readEntries: vi.fn(),
}))
vi.mock("@stellar/freighter-api", () => ({
  signMessage: async (_: string, opts: { address: string }) => ({
    signedMessage: "signed",
    signerAddress: opts.address,
  }),
}))
const source = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF"
const id = fixture.document.task_id
const config = {
  network: "testnet",
  network_passphrase: Networks.TESTNET,
  escrow_contract: contract,
  registry_contract: registry,
  usdc_contract: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  wasm_hashes: {
    registry: "75ccd0920aee9615e77df950f0f01140fc3662999ee12a215181e6f12a8ae068",
    escrow: "be269a87323c3f3b7a59a219be079894d6e1028c601e3bc3cf3883c00197bfee",
  },
}
const complete = (delivered: number, expected: number) => ({ type: "complete", data: { delivered, expected } })
afterEach(() => {
  if (typeof sessionStorage !== "undefined") forgetRemote()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})
it("limits the development proxy to supported methods, paths and audiences", () => {
  const q = new URLSearchParams()
  expect(destination("GET", "/.well-known/agent-card.json", q)?.hostname).toBe("mcp.agentbrujula.com")
  expect(destination("POST", "/api/v2/escrows/" + id + "/execute", q)?.hostname).toBe("api.agentbrujula.com")
  for (const p of ["/api/v2/transactions", "/api/v2/agents/transactions", "//example.org", "/api/v2/escrows/other/execute"])
    expect(destination("POST", p, q)).toBeNull()
  expect(destination("GET", "/api/v2/agents", new URLSearchParams({ offset: "50", x: "1" }))?.search).toBe("?limit=50&offset=50")
  expect(destination("GET", "/api/v2/agents", new URLSearchParams({ offset: "-1" }))).toBeNull()
})
it("rejects foreign networks, deployments, tokens and contract hashes", () => {
  verifyDeployment(config)
  for (const patch of [
    { network: "public" },
    { network_passphrase: Networks.PUBLIC },
    { registry_contract: contract },
    { usdc_contract: registry },
    { wasm_hashes: {} },
  ])
    expect(() => verifyDeployment({ ...config, ...patch })).toThrow()
})
it("requires every delivery and rejects partial or failed execution", async () => {
  expect(await completed(events({ type: "delivered" }, complete(1, 1)))).toBe(true)
  expect(await completed(events(complete(1, 2)))).toBe(false)
  expect(await completed(events({ type: "error" }, complete(1, 1)))).toBe(false)
  expect(await completed(events({ type: "delivered" }))).toBe(false)
  expect(await completed(events())).toBe(false)
})
it("binds the delivery to the exact submitted brief", () => {
  expect(() =>
    extractOutput(decodeZip(fixture.zip), fixture.document.deliverable.files, "different"),
  ).toThrow()
})
it("uses the server task ID, SEP-53, authenticated execution and the backend ZIP format", async () => {
  const origin = "http://127.0.0.1:3012"
  const tab = new Map<string, string>()
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => tab.get(k),
    setItem: (k: string, v: string) => tab.set(k, v),
    removeItem: (k: string) => tab.delete(k),
  })
  vi.stubGlobal("location", { origin })
  const now = Math.floor(Date.now() / 1000)
  const iso = (t: number) => new Date(t * 1000).toISOString().replace(".000Z", "Z")
  const nonce = "ab".repeat(32)
  const message = [
    "127.0.0.1:3012 wants you to sign in with your Stellar account:",
    source,
    "",
    "Audience: " + origin,
    "Network: testnet",
    "Nonce: " + nonce,
    "Issued At: " + iso(now),
    "Expiration Time: " + iso(now + 300),
  ].join("\n")
  const terms = {
    task: "Test request",
    shares: [{ handle: "pm-planner", amount_usdc: "0.1" }],
    arbiter: source,
    review_window_seconds: 86400,
    deadline_seconds: 3600,
  }
  const client = vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    const auth = new Headers(init.headers).get("authorization")
    expect(auth).toBe(/escrows$|execute$|package$/.test(path) ? "Bearer sample" : null)
    if (path.endsWith("/config")) return ok(config)
    if (path.endsWith("/sessions/challenges"))
      return ok({
        message,
        nonce,
        network: "testnet",
        issued_at: now,
        expires_at: now + 300,
        audience: origin,
      })
    if (path.endsWith("/sessions")) return ok({ token: "sample", expires_in: 3600 }, 201)
    if (path.endsWith("/escrows")) {
      expect(JSON.parse(String(init.body))).toEqual({ ...terms, shares: [{ agent: "pm-planner", amount_usdc: "0.1" }] })
      return ok({
        task_id: id,
        source,
        contract_id: contract,
        network_passphrase: Networks.TESTNET,
        other_signers: [],
        function: "create_escrow",
        review_window_seconds: 86400,
        amount_usdc: "0.1",
        unsigned_xdr: "unsigned",
        deadline_unix: now + 3600,
      })
    }
    expect(path).toContain("/escrows/" + id + "/")
    if (path.endsWith("/execute")) return events(complete(1, 1))
    if (path.endsWith("/evidence/pm-planner")) return ok({ document: fixture.document })
    if (path.endsWith("/package")) return new Response(decodeZip(fixture.zip))
    throw Error(path)
  })
  vi.stubGlobal("fetch", client)
  const wallet = async () => source
  expect((await remoteBuild(source, terms, undefined, wallet)).id).toBe(id)
  const submitted = new Map([
    [
      id,
      {
        client: source,
        status: ["Submitted"],
        payees: [{ handle: "pm-planner", evidence: Buffer.from(fixture.hash, "hex") }],
      },
    ],
  ])
  vi.mocked(readEntries)
    .mockResolvedValueOnce(new Map([[id, { client: source, status: ["Funded"] }]]))
    .mockResolvedValue(submitted)
  for (let i = 0; i < 2; i++)
    expect((await remoteExecute(id, source, wallet, terms.task))[0].output).toBe("Brújula ✓")
  expect(client.mock.calls.filter(([u]) => u.endsWith("/execute"))).toHaveLength(1)
})
