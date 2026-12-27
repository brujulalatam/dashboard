/**
 * The last look at a transaction before the wallet signs it.
 *
 * Trustless Work's API builds it and Brújula's API relays it, and a wallet
 * shows a contract call that few people can read. So the page itself decodes
 * it: it has to be the one call the screen describes, with the agreed terms,
 * and authorise nothing else. The backend runs the same checks
 * (`trustless-work/envelope.ts`); this copy does not depend on them.
 */

import {
  Address,
  Asset,
  FeeBumpTransaction,
  Keypair,
  scValToNative,
  TransactionBuilder,
  type Operation,
  type Transaction,
  type xdr,
} from "stellar-sdk-17"
import { hex } from "@/lib/evidence"
import { toUnits } from "@/lib/payments/amounts"
import type { Payment, Step } from "@/lib/payments/types"
import { isKnownCode, PASSPHRASE, USDC_ISSUER } from "@/lib/payments/network"

export class EnvelopeError extends Error {
  override name = "EnvelopeError"
}

/** 5 XLM. These calls cost well under one. */
const MAX_FEE_STROOPS = 50_000_000

/** The Stellar Asset Contract of Circle's USDC on this network, computed here and not taken from the API. */
export function usdcContract(): string {
  return new Asset("USDC", USDC_ISSUER).contractId(PASSPHRASE)
}

type Call = { contract: string; fn: string; args: unknown[] }

function decode(args: xdr.InvokeContractArgs): Call {
  return {
    contract: Address.fromScAddress(args.contractAddress).toString(),
    fn: String(args.functionName),
    args: args.args.map((arg) => scValToNative(arg) as unknown),
  }
}

type EscrowRecord = {
  engagement_id?: unknown
  amount?: unknown
  platform_fee?: unknown
  roles?: Record<string, unknown>
  milestones?: { approved?: unknown; evidence?: unknown; status?: unknown }[]
  flags?: Record<string, unknown>
  trustline?: { address?: unknown }
}

/** The contract the client is about to create or pay says what the screen says, and starts from zero. */
function requireTerms(value: unknown, payment: Payment): void {
  const escrow = (value ?? {}) as EscrowRecord
  const pairs: [string, unknown, unknown][] = [
    ["payment", escrow.engagement_id, payment.id],
    ["amount", escrow.amount, toUnits(payment.amount_usdc)],
    ["platform fee", escrow.platform_fee, 0],
    ["approver", escrow.roles?.approver, payment.client],
    ["release signer", escrow.roles?.release_signer, payment.client],
    ["agent", escrow.roles?.service_provider, payment.roles.service_provider],
    ["receiver", escrow.roles?.receiver, payment.roles.receiver],
    ["resolver", escrow.roles?.dispute_resolver, payment.roles.resolver],
    ["platform", escrow.roles?.platform, payment.roles.platform],
    ["token", escrow.trustline?.address, usdcContract()],
    ["milestones", escrow.milestones?.length, 1],
  ]
  const wrong = pairs.find(([, actual, expected]) => actual !== expected)
  if (wrong) throw new EnvelopeError(`The contract's ${wrong[0]} is not the agreed one`)
  const [milestone] = escrow.milestones!
  // It takes both at creation. Without them here, a later delivery was written by the agent's key.
  const delivered = milestone.evidence || milestone.status === "delivered"
  if (Object.values(escrow.flags ?? {}).some(Boolean) || milestone.approved || delivered) {
    throw new EnvelopeError("The contract would start already delivered, approved or closed")
  }
}

function requireArgs(args: unknown[], wanted: unknown[]): void {
  if (args.length !== wanted.length || wanted.some((value, i) => args[i] !== value)) {
    throw new EnvelopeError("The transaction's arguments are not the expected ones")
  }
}

const FUNCTIONS: Record<Step, string> = {
  deploy: "tw_new_single_release_escrow",
  fund: "fund_escrow",
  approve: "approve_milestone",
  release: "release_funds",
  dispute: "dispute_escrow",
}

function checkCall(call: Call, step: Step, payment: Payment): void {
  const { client } = payment
  const { args } = call
  // A deploy goes through Trustless Work's own contract, and what it created is checked before the deposit
  // (`requireKnownCode`). Every other call goes to this payment's.
  if (step !== "deploy" && (!payment.contract_id || call.contract !== payment.contract_id)) {
    throw new EnvelopeError(`The transaction calls ${call.contract}`)
  }
  if (call.fn !== FUNCTIONS[step]) throw new EnvelopeError(`The transaction calls ${call.fn}`)
  switch (step) {
    case "deploy": {
      const [signer, code, , init, initArgs] = args
      if (signer !== client || init !== "initialize_escrow" || !Array.isArray(initArgs) || initArgs.length !== 1) {
        throw new EnvelopeError("The contract is not created as agreed")
      }
      if (!isKnownCode(hex(code as Uint8Array))) {
        throw new EnvelopeError("The contract would run unknown code")
      }
      return requireTerms(initArgs[0], payment)
    }
    case "fund": {
      const [signer, escrow, amount, ...rest] = args
      if (signer !== client || amount !== toUnits(payment.amount_usdc) || rest.length) {
        throw new EnvelopeError("The deposit is not the agreed one")
      }
      return requireTerms(escrow, payment)
    }
    case "approve":
      return requireArgs(args, [0, client])
    case "release":
      // The second one is the account Trustless Work collects its fee on; the contract fixes the fee.
      if (args[0] !== client || args.length !== 2) throw new EnvelopeError("The release is not the agreed one")
      return
    case "dispute":
      return requireArgs(args, [client])
  }
}

/** The signature also covers these: each must be this same call and, at most, the deposit. */
function checkAuthorization(
  entry: xdr.SorobanAuthorizationEntry,
  root: xdr.InvokeContractArgs,
  step: Step,
  payment: Payment,
): void {
  if (entry.credentials.type !== "sorobanCredentialsSourceAccount") {
    throw new EnvelopeError("The transaction asks for a second signature")
  }
  const { function: authorized, subInvocations } = entry.rootInvocation
  if (
    authorized.type !== "sorobanAuthorizedFunctionTypeContractFn" ||
    authorized.contractFn.toXDR("base64") !== root.toXDR("base64")
  ) {
    throw new EnvelopeError("The transaction authorises another call")
  }
  if (!subInvocations.length) return
  const [sub] = subInvocations
  if (
    step !== "fund" ||
    subInvocations.length > 1 ||
    sub.subInvocations.length ||
    sub.function.type !== "sorobanAuthorizedFunctionTypeContractFn"
  ) {
    throw new EnvelopeError("The transaction authorises more than it should")
  }
  const transfer = decode(sub.function.contractFn)
  if (transfer.contract !== usdcContract() || transfer.fn !== "transfer") {
    throw new EnvelopeError("The transaction authorises a different transfer")
  }
  requireArgs(transfer.args, [payment.client, payment.contract_id, toUnits(payment.amount_usdc)])
}

/** Throws `EnvelopeError` unless `xdrText` is exactly `step` of `payment`. */
export function checkStep(xdrText: string, step: Step, payment: Payment): Transaction {
  let tx: Transaction | FeeBumpTransaction
  try {
    tx = TransactionBuilder.fromXDR(xdrText, PASSPHRASE)
  } catch {
    throw new EnvelopeError("This is not a transaction")
  }
  if (tx instanceof FeeBumpTransaction) throw new EnvelopeError("The transaction has another fee payer")
  if (tx.source !== payment.client) throw new EnvelopeError("The transaction belongs to another account")
  if (tx.signatures.length) throw new EnvelopeError("The transaction is already signed")
  if (Number(tx.fee) > MAX_FEE_STROOPS) throw new EnvelopeError("The transaction's network fee is too high")
  if (tx.operations.length !== 1) throw new EnvelopeError("The transaction does more than one thing")
  const op = tx.operations[0] as Operation.InvokeHostFunction
  if (op.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") {
    throw new EnvelopeError("The transaction does not call a contract")
  }
  if (op.source && op.source !== payment.client) throw new EnvelopeError("The transaction belongs to another account")
  const root = op.func.invokeContract
  checkCall(decode(root), step, payment)
  for (const entry of op.auth ?? []) checkAuthorization(entry, root, step, payment)
  return tx
}

/** The wallet signed this very transaction, with the account it belongs to. */
export function isSignedBy(signedXdr: string, tx: Transaction, address: string): boolean {
  const signed = TransactionBuilder.fromXDR(signedXdr, PASSPHRASE)
  const hash = tx.hash()
  if (signed instanceof FeeBumpTransaction || hex(signed.hash()) !== hex(hash)) return false
  const key = Keypair.fromPublicKey(address)
  return signed.signatures.some((signature) => key.verify(hash, signature.signature))
}
