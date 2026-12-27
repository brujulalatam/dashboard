/** The payments library against what Stellar and the API really answer. */

import { Address, Keypair, nativeToScVal, scValToNative, SorobanDataBuilder, TransactionBuilder, xdr, type Operation, type Transaction } from "stellar-sdk-17"
import { PaymentError, runAgent } from "@/lib/payments/api"
import { readContract, requireKnownCode, requireRegisteredAgent } from "@/lib/payments/contract"
import { PASSPHRASE, REGISTRY, USDC_ISSUER } from "@/lib/payments/network"
import { getTestUsdc, readFunds } from "@/lib/payments/usdc"
import type { WorkEvent } from "@/lib/payments/types"
import { events as streamOf, refusal } from "@/test/answers"
import { CLIENT, CONTRACT, escrowScVal, payment, paymentAt, signedWith, WASM_HASH } from "@/test/payment-fixtures"

const wallet = vi.hoisted(() => ({ signTransaction: vi.fn() }))
vi.mock("@/lib/wallet", () => wallet)
vi.mock("@/lib/wallet-auth", () => ({ walletAuthFetch: (url: string, init: RequestInit) => fetch(url, init) }))

const network = vi.fn<(url: string, init?: RequestInit) => Response | Promise<Response>>()
beforeEach(() => {
  network.mockReset()
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) =>
    network(input instanceof Request ? input.url : String(input), init))
})
afterEach(() => vi.unstubAllGlobals())

describe("a payment's contract", () => {
  const hash = "ab".repeat(32)
  /** What `getLedgerEntries` returns for the contract's `Escrow` entry. */
  function ledger(value: xdr.ScVal | null, key: xdr.ScVal = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Escrow")])) {
    const contract = new Address(CONTRACT).toScAddress()
    const durability = xdr.ContractDataDurability.persistent
    const entries = value === null ? [] : [{
      key: xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract, key, durability })).toXDR("base64"),
      xdr: xdr.LedgerEntryData.contractData(
        new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract, key, durability, val: value }),
      ).toXDR("base64"),
      lastModifiedLedgerSeq: 1,
    }]
    network.mockImplementation((_, init) =>
      Response.json({ jsonrpc: "2.0", id: JSON.parse(String(init?.body ?? "{}")).id ?? 1, result: { latestLedger: 2, entries } }))
  }

  it("gives the payment, the evidence and who can write it", async () => {
    ledger(escrowScVal(payment(), hash))
    expect(await readContract(CONTRACT)).toEqual({
      payment: payment().id,
      evidence: hash,
      provider: payment().roles.service_provider,
    })
  })

  it("has no evidence before the delivery", async () => {
    ledger(escrowScVal(payment()))
    expect((await readContract(CONTRACT))?.evidence).toBeNull()
  })

  it("is null when there is none, or it is some other contract", async () => {
    ledger(null)
    expect(await readContract(CONTRACT)).toBeNull()
    ledger(xdr.ScVal.scvMap([]))
    expect(await readContract(CONTRACT)).toBeNull()
  })

  const running = (code: Buffer) =>
    ledger(
      xdr.ScVal.scvContractInstance(
        new xdr.ScContractInstance({ executable: xdr.ContractExecutable.contractExecutableWasm(code), storage: null }),
      ),
      xdr.ScVal.scvLedgerKeyContractInstance(),
    )

  it("takes a deposit only while it runs Trustless Work's code", async () => {
    running(Buffer.from(WASM_HASH, "hex"))
    await expect(requireKnownCode(CONTRACT)).resolves.toBeUndefined()
    running(Buffer.alloc(32, 1))
    await expect(requireKnownCode(CONTRACT)).rejects.toMatchObject({ code: "unexpected_transaction" })
  })

  it("waits for a node that has not seen it yet, and does not take a silent one for a yes", async () => {
    vi.useFakeTimers()
    try {
      ledger(null)
      const checked = expect(requireKnownCode(CONTRACT)).rejects.toMatchObject({ code: "offline" })
      await vi.runAllTimersAsync()
      await checked
      expect(network.mock.calls.length).toBeGreaterThan(1)
    } finally {
      vi.useRealTimers()
    }
    network.mockImplementation(() => new Response("down", { status: 503 }))
    await expect(requireKnownCode(CONTRACT)).rejects.toMatchObject({ code: "offline" })
  })

  it("does not take an RPC that fails for a missing contract", async () => {
    network.mockImplementation(() => new Response("down", { status: 503 }))
    await expect(readContract(CONTRACT)).rejects.toBeDefined()
  })
})

describe("an agent's record", () => {
  const { roles } = payment()
  /** What simulating `terms` on the registry returns. */
  function registered(terms: Record<string, string> | null) {
    const value = terms === null ? xdr.ScVal.scvVoid() : nativeToScVal(
      Object.fromEntries(Object.entries(terms).map(([name, account]) => [name, new Address(account)])),
      { type: Object.fromEntries(Object.keys(terms).map((name) => [name, ["symbol", null]])) },
    )
    network.mockImplementation((_, init) =>
      Response.json({
        jsonrpc: "2.0",
        id: JSON.parse(String(init!.body)).id,
        result: { latestLedger: 2, minResourceFee: "1", transactionData: new SorobanDataBuilder().build().toXDR("base64"), events: [], results: [{ auth: [], xdr: value.toXDR("base64") }] },
      }))
  }

  it("has to name the accounts the payment names", async () => {
    registered({ delivery_key: roles.service_provider, payout: roles.receiver })
    await expect(requireRegisteredAgent(payment())).resolves.toBeUndefined()
    const { transaction } = JSON.parse(String(network.mock.calls[0]![1]!.body)).params
    const [call] = (TransactionBuilder.fromXDR(transaction, PASSPHRASE) as Transaction).operations as Operation.InvokeHostFunction[]
    const { func } = call!
    if (func.type !== "hostFunctionTypeInvokeContract") throw new Error(func.type)
    const { contractAddress, functionName, args } = func.invokeContract
    expect([Address.fromScAddress(contractAddress).toString(), String(functionName), scValToNative(args[0]!)]).toEqual([REGISTRY, "terms", payment().agent])
  })

  it.each([
    ["another payout", { delivery_key: roles.service_provider, payout: CLIENT.publicKey() }],
    ["another delivery key", { delivery_key: CLIENT.publicKey(), payout: roles.receiver }],
    ["no record", null],
  ])("stops the payment with %s", async (_, terms) => {
    registered(terms)
    await expect(requireRegisteredAgent(payment())).rejects.toMatchObject({ code: "unexpected_transaction" })
  })

  it("does not take a silent RPC for a yes", async () => {
    network.mockImplementation(() => new Response("down", { status: 503 }))
    await expect(requireRegisteredAgent(payment())).rejects.toMatchObject({ code: "offline" })
  })
})

describe("USDC", () => {
  const usdc = (balance: string, issuer = USDC_ISSUER) =>
    ({ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer, balance })
  const account = (...balances: object[]) => Response.json({ sequence: "41", balances })

  it("counts only Circle's", async () => {
    const fake = Keypair.random().publicKey()
    network.mockResolvedValueOnce(account(usdc("900.0000000", fake), usdc("1.5000000")))
    expect(await readFunds(CLIENT.publicKey())).toEqual({ active: true, trustline: true, usdc: 15_000_000n })
    network.mockResolvedValueOnce(new Response("", { status: 404 }))
    expect(await readFunds(CLIENT.publicKey())).toEqual({ active: false, trustline: false, usdc: 0n })
  })

  it("comes from a swap of test XLM that a new wallet signs once, at the best price and with a ceiling", async () => {
    wallet.signTransaction.mockImplementation(async (text: string) => signedWith(CLIENT, text))
    let created = false
    let sent = ""
    network.mockImplementation((url, init) => {
      if (url.startsWith("https://friendbot.stellar.org/")) {
        created = true
        return Response.json({})
      }
      if (url.includes("/paths/strict-receive")) {
        return Response.json({ _embedded: { records: [{ source_amount: "9.0000000", path: [] }, { source_amount: "1.5000000", path: [] }] } })
      }
      if (url.endsWith("/transactions")) {
        sent = (init!.body as URLSearchParams).get("tx")!
        return Response.json({ successful: true })
      }
      return created ? account() : new Response("", { status: 404 })
    })
    await getTestUsdc(CLIENT.publicKey(), 50_000_000n)

    expect(wallet.signTransaction).toHaveBeenCalledTimes(1)
    const { operations } = TransactionBuilder.fromXDR(sent, PASSPHRASE) as Transaction
    expect(operations.map((operation) => operation.type)).toEqual(["changeTrust", "pathPaymentStrictReceive"])
    expect(operations[1]).toMatchObject({ destination: CLIENT.publicKey(), destAmount: "5.0000000", sendMax: "1.9000000" })
  })

  it("says so when nobody sells", async () => {
    network.mockImplementation((url) => (url.includes("/paths/") ? Response.json({ _embedded: { records: [] } }) : account()))
    await expect(getTestUsdc(CLIENT.publicKey(), 1n)).rejects.toMatchObject({ code: "no_test_usdc" })
  })
})

describe("the agent's run", () => {
  const stream = (...chunks: string[]) =>
    new Response(new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk))
        controller.close()
      },
    }))
  const events: WorkEvent[] = []
  beforeEach(() => void (events.length = 0))
  const run = () => runAgent("pay-1", (event) => events.push(event))

  it("reads events however the network cuts them", async () => {
    const done = JSON.stringify({ type: "complete", message: "", data: paymentAt("delivered") })
    network.mockResolvedValue(stream(': ping\n\ndata: {"type":"log","message":"a","da', 'ta":{"stage":"working"}}\n\nda', `ta: ${done}\n\n`))
    expect((await run())?.status).toBe("delivered")
    expect(events).toEqual([{ type: "log", message: "a", data: { stage: "working" } }])
  })

  it("is null when the stream is cut before the end, because the server goes on", async () => {
    network.mockResolvedValue(streamOf({ type: "log", message: "a" }))
    expect(await run()).toBeNull()
  })

  it("is null when the work failed: the payment says what became of it", async () => {
    network.mockResolvedValue(streamOf({ type: "error", message: "The agent failed", code: "agent_failed" }))
    expect(await run()).toBeNull()
    expect(events).toEqual([])
  })

  it("keeps the API's code when it refuses, and has one for what did not come from it", async () => {
    network.mockResolvedValueOnce(refusal(409, "wrong_state"))
    await expect(run()).rejects.toMatchObject({ code: "wrong_state", status: 409 })
    network.mockResolvedValueOnce(new Response("slow down", { status: 429 }))
    await expect(run()).rejects.toMatchObject({ code: "too_many_requests" })
    network.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    const failure = await run().catch((error) => error)
    expect(failure).toBeInstanceOf(PaymentError)
    expect(failure.code).toBe("offline")
  })

  it("tells a wallet on the other network from one that did not sign in", async () => {
    network.mockRejectedValueOnce(new Error("Switch your wallet to Stellar Testnet"))
    await expect(run()).rejects.toMatchObject({ code: "wrong_network" })
    network.mockRejectedValueOnce(new Error("Wallet changed during sign-in"))
    await expect(run()).rejects.toMatchObject({ code: "signed_out" })
  })
})
