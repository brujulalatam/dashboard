/**
 * A payment held by Trustless Work, and the transactions its API would build
 * for it: real unsigned envelopes, so the page's own checks run on them.
 * Imports nothing of the app but types, so plain Node can load it too.
 */

import { Account, Address, Asset, Keypair, Operation, StrKey, TransactionBuilder, xdr } from "stellar-sdk-17"
import type { Payment, PaymentsConfig, Step } from "@/lib/payments/types"

const key = (n: number) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, n))
export const CLIENT = key(1)
export const OTHER = key(2)
const [PROVIDER, RECEIVER, RESOLVER, PLATFORM, FEES] = [3, 4, 5, 6, 7].map((n) => key(n).publicKey())
export const CONTRACT = StrKey.encodeContract(Buffer.alloc(32, 8))
const DEPLOYER = StrKey.encodeContract(Buffer.alloc(32, 9))
export const WASM_HASH = "07".repeat(32)
export const PASSPHRASE = "Test SDF Network ; September 2015"
const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
export const USDC = new Asset("USDC", USDC_ISSUER).contractId(PASSPHRASE)

export const PAYMENT_CONFIG: PaymentsConfig = {
  enabled: true,
  network: "testnet",
  network_passphrase: PASSPHRASE,
  rpc_url: "https://soroban-testnet.stellar.org",
  usdc_issuer: USDC_ISSUER,
  usdc_contract: USDC,
  platform: PLATFORM,
  resolver: RESOLVER,
  wasm_hashes: [WASM_HASH],
  fee_bps: 30,
  delivery_seconds: 3600,
  review_seconds: 86_400,
  release_after_review: false,
  agents: ["competitive-intel", "trend-watch"],
}

export function payment(over: Partial<Payment> = {}): Payment {
  return {
    id: `pay-${"ab".repeat(12)}`,
    agent: "competitive-intel",
    client: CLIENT.publicKey(),
    task: "Compare three competitors",
    amount_usdc: "0.5",
    status: "draft",
    work: "waiting",
    outcome: null,
    contract_id: null,
    contract_url: null,
    created_at: 1_798_000_000,
    funded_at: null,
    deadline: null,
    delivered_at: null,
    review_ends_at: null,
    closed_at: null,
    dispute: null,
    client_amount_usdc: null,
    roles: { service_provider: PROVIDER, receiver: RECEIVER, resolver: RESOLVER, platform: PLATFORM },
    output: null,
    evidence_hash: null,
    transactions: [],
    ...over,
  }
}

/** The same payment further along. */
export function paymentAt(status: Payment["status"], over: Partial<Payment> = {}): Payment {
  const onChain = status === "draft" ? {} : { contract_id: CONTRACT, contract_url: `https://stellar.expert/explorer/testnet/contract/${CONTRACT}` }
  const funded = ["draft", "deployed"].includes(status) ? {} : { funded_at: 1_798_000_060, deadline: 1_798_003_660 }
  const delivered = ["delivered", "approved", "released"].includes(status)
    ? { work: "delivered" as const, delivered_at: 1_798_000_300, output: "## Findings\n\nAcme is cheaper.", evidence_hash: "cd".repeat(32) }
    : {}
  return payment({ status, ...onChain, ...funded, ...delivered, ...over })
}

const address = (value: string) => xdr.ScVal.scvAddress(new Address(value).toScAddress())
const string = (value: string) => xdr.ScVal.scvString(value)
const i128 = (value: bigint) =>
  xdr.ScVal.scvI128(new xdr.Int128Parts({ hi: value >> 64n, lo: value & 0xffffffffffffffffn }))
const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((name) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val: fields[name] })),
  )

const units = (usdc: string) => BigInt(Math.round(Number(usdc) * 1e7))

/** What the contract stores for a payment. `evidence` as the agent would have written it. */
export function escrowScVal(p: Payment, evidence = "", status = evidence ? "delivered" : "pending"): xdr.ScVal {
  return struct({
    engagement_id: string(p.id),
    title: string("Agent Brujula"),
    description: string("Work"),
    amount: i128(units(p.amount_usdc)),
    platform_fee: xdr.ScVal.scvU32(0),
    receiver_memo: xdr.ScVal.scvU32(0),
    roles: struct({
      approver: address(p.client),
      release_signer: address(p.client),
      service_provider: address(p.roles.service_provider),
      receiver: address(p.roles.receiver),
      platform: address(p.roles.platform),
      dispute_resolver: address(p.roles.resolver),
    }),
    milestones: xdr.ScVal.scvVec([
      struct({
        description: string("Delivery"),
        status: string(status),
        evidence: string(evidence),
        approved: xdr.ScVal.scvBool(false),
      }),
    ]),
    flags: struct({
      disputed: xdr.ScVal.scvBool(false),
      released: xdr.ScVal.scvBool(false),
      resolved: xdr.ScVal.scvBool(false),
    }),
    trustline: struct({ address: address(USDC) }),
  })
}

export type EnvelopeParts = {
  source: string
  contract: string
  fn: string
  args: xdr.ScVal[]
  /** What the signature lets the called contract do with the client's USDC. */
  transfer: xdr.ScVal[] | null
  fee: string
  operations: number
}

/** The unsigned transaction for a step. `change` tampers with it before it is built. */
export function envelopeFor(step: Step, p: Payment, change: (parts: EnvelopeParts) => void = () => undefined): string {
  const client = address(p.client)
  const amount = i128(units(p.amount_usdc))
  const contract = p.contract_id ?? CONTRACT
  const calls: Record<Step, { fn: string; args: xdr.ScVal[] }> = {
    deploy: {
      fn: "tw_new_single_release_escrow",
      args: [
        client,
        xdr.ScVal.scvBytes(Buffer.from(WASM_HASH, "hex")),
        xdr.ScVal.scvBytes(Buffer.alloc(32, 1)),
        xdr.ScVal.scvSymbol("initialize_escrow"),
        xdr.ScVal.scvVec([escrowScVal(p)]),
        xdr.ScVal.scvVec([]),
      ],
    },
    fund: { fn: "fund_escrow", args: [client, escrowScVal(p), amount] },
    approve: { fn: "approve_milestone", args: [xdr.ScVal.scvU32(0), client] },
    release: { fn: "release_funds", args: [client, address(FEES)] },
    dispute: { fn: "dispute_escrow", args: [client] },
  }
  const parts: EnvelopeParts = {
    source: p.client,
    contract: step === "deploy" ? DEPLOYER : contract,
    ...calls[step],
    transfer: step === "fund" ? [client, address(contract), amount] : null,
    fee: "100000",
    operations: 1,
  }
  change(parts)

  const invocation = (id: string, functionName: string, args: xdr.ScVal[], subInvocations: xdr.SorobanAuthorizedInvocation[]) =>
    new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({ contractAddress: new Address(id).toScAddress(), functionName, args }),
      ),
      subInvocations,
    })
  const auth = [
    new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: invocation(
        parts.contract,
        parts.fn,
        parts.args,
        parts.transfer ? [invocation(USDC, "transfer", parts.transfer, [])] : [],
      ),
    }),
  ]
  const builder = new TransactionBuilder(new Account(parts.source, "1"), { fee: parts.fee, networkPassphrase: PASSPHRASE })
  for (let i = 0; i < parts.operations; i++) {
    builder.addOperation(
      Operation.invokeContractFunction({ contract: parts.contract, function: parts.fn, args: parts.args, auth }),
    )
  }
  return builder.setTimeout(300).build().toXDR()
}

/** What a wallet answers. */
export function signedWith(keypair: Keypair, xdrText: string): string {
  const tx = TransactionBuilder.fromXDR(xdrText, PASSPHRASE)
  tx.sign(keypair)
  return tx.toXDR()
}

export const scval = { address, i128, string }
