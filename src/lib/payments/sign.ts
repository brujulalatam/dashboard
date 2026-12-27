/** One step of a payment, from the API to the wallet and back: build, check, sign, send. */

import type { Transaction } from "stellar-sdk-17"
import { signTransaction } from "@/lib/wallet"
import { buildStep, isWrongNetwork, PaymentError, submitStep } from "@/lib/payments/api"
import type { Payment, Step } from "@/lib/payments/types"

export type SignPhase = "preparing" | "signing" | "sending"

/** What went wrong in the wallet. Each kit module words it differently and none of them has codes. */
export function walletError(error: unknown): PaymentError {
  const message =
    error instanceof Error ? error.message
    : error && typeof error === "object" && "message" in error ? String(error.message)
    : String(error)
  if (isWrongNetwork(message) || /network/i.test(message)) return new PaymentError("wrong_network", message)
  if (/reject|cancel|declin|denied|clos/i.test(message)) return new PaymentError("cancelled", message)
  return new PaymentError("wallet", message)
}

/** Have the wallet sign a transaction this page checked or built, and make sure it signed that one. */
export async function signOwn(tx: Transaction, address: string): Promise<string> {
  const { isSignedBy } = await import("@/lib/payments/envelope")
  let signed: string
  try {
    signed = await signTransaction(tx.toXDR())
  } catch (error) {
    throw walletError(error)
  }
  if (!isSignedBy(signed, tx, address)) {
    throw new PaymentError("wrong_wallet", `The transaction needs the signature of ${address}`)
  }
  return signed
}

export async function signStep(
  payment: Payment,
  step: Step,
  onPhase: (phase: SignPhase) => void,
  reason?: string,
): Promise<Payment> {
  onPhase("preparing")
  const [built, { checkStep }] = await Promise.all([
    buildStep(payment.id, step, reason),
    import("@/lib/payments/envelope"),
  ])
  let tx: Transaction
  try {
    tx = checkStep(built.unsigned_xdr, step, payment)
  } catch (error) {
    throw new PaymentError("unexpected_transaction", error instanceof Error ? error.message : String(error))
  }
  if (step === "deploy" || step === "fund") {
    const { requireKnownCode, requireRegisteredAgent } = await import("@/lib/payments/contract")
    await Promise.all([requireRegisteredAgent(payment), step === "fund" && requireKnownCode(payment.contract_id!)])
  }
  onPhase("signing")
  const signed = await signOwn(tx, payment.client)
  onPhase("sending")
  return submitStep(payment.id, signed)
}
