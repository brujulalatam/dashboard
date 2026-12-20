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
  token: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  wasm_hashes: {
    registry: "75ccd0920aee9615e77df950f0f01140fc3662999ee12a215181e6f12a8ae068",
    escrow: "be269a87323c3f3b7a59a219be079894d6e1028c601e3bc3cf3883c00197bfee",
  },
}
const stream = 'data: {"type":"complete","data":{"delivered":1,"expected":1}}\n\n'
afterEach(() => {
  if (typeof sessionStorage !== "undefined") forgetRemote()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})
it("limits the development proxy to supported methods, paths and audiences", () => {
  const q = new URLSearchParams()
  expect(destination("GET", "/.well-known/agent-card.json", q)?.hostname).toBe("mcp.agentbrujula.com")
  expect(destination("POST", "/api/v2/escrows/" + id + "/execute", q)?.hostname).toBe("api.agentbrujula.com")
  for (const p of ["/api/v2/tx", "/api/v2/agents/build", "//example.org", "/api/v2/escrows/other/execute"])
    expect(destination("POST", p, q)).toBeNull()
  expect(
    destination(
      "GET",
      "/api/auth/sep53-challenge",
      new URLSearchParams({ public_key: source, audience: "https://example.org" }),
    ),
  ).toBeNull()
})
it("rejects foreign networks, deployments, tokens and contract hashes", () => {
  verifyDeployment(config)
  for (const patch of [
    { network: "public" },
    { network_passphrase: Networks.PUBLIC },
    { registry_contract: contract },
    { token: registry },
    { wasm_hashes: {} },
  ])
    expect(() => verifyDeployment({ ...config, ...patch })).toThrow()
})
it("requires complete SSE delivery and rejects partial or failed execution", () => {
  expect(completed(stream)).toBe(true)
  expect(completed(stream.replace('"expected":1', '"expected":2'))).toBe(false)
  expect(completed('data: {"type":"error"}\n\n' + stream)).toBe(false)
  expect(completed('data: {"type":"delivered"}\n\n')).toBe(false)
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
    expect(auth).toBe(/build-create$|execute$|zip$/.test(path) ? "Bearer sample" : null)
    if (path.endsWith("/config")) return Response.json(config)
    if (path.endsWith("/sep53-challenge"))
      return Response.json({
        message,
        nonce,
        network: "testnet",
        issued_at: now,
        expires_at: now + 300,
        audience: origin,
      })
    if (path.endsWith("/session")) return Response.json({ token: "sample", expires_in: 3600 })
    if (path.endsWith("/build-create")) {
      expect(JSON.parse(String(init.body))).toEqual(terms)
      return Response.json({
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
    if (path.endsWith("/execute")) return new Response(stream)
    if (path.endsWith("/evidence/pm-planner")) return Response.json({ document: fixture.document })
    if (path.endsWith("/zip")) return new Response(decodeZip(fixture.zip))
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
