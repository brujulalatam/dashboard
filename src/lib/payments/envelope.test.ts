// @vitest-environment node
import { xdr } from "stellar-sdk-17"
import { checkStep, EnvelopeError, isSignedBy } from "@/lib/payments/envelope"
import { isKnownCode } from "@/lib/payments/network"
import type { Payment, Step } from "@/lib/payments/types"
import {
  CLIENT,
  envelopeFor,
  escrowScVal,
  OTHER,
  payment,
  paymentAt,
  scval,
  signedWith,
  type EnvelopeParts,
} from "@/test/payment-fixtures"

const AT: Record<Step, Payment> = {
  deploy: payment(),
  fund: paymentAt("deployed"),
  approve: paymentAt("delivered"),
  release: paymentAt("approved"),
  dispute: paymentAt("delivered"),
}
const steps = Object.keys(AT) as Step[]
const check = (step: Step, change?: (parts: EnvelopeParts) => void) =>
  checkStep(envelopeFor(step, AT[step], change), step, AT[step])

describe("the check before the wallet signs", () => {
  it.each(steps)("accepts the agreed %s", (step) => {
    expect(check(step).source).toBe(CLIENT.publicKey())
  })

  it.each(steps)("refuses a %s that belongs to another account", (step) => {
    expect(() => check(step, (parts) => (parts.source = OTHER.publicKey()))).toThrow("another account")
  })

  it.each(steps)("refuses a %s with a second operation, or an absurd fee", (step) => {
    expect(() => check(step, (parts) => (parts.operations = 2))).toThrow(EnvelopeError)
    expect(() => check(step, (parts) => (parts.fee = "60000000"))).toThrow("fee")
  })

  it.each(steps)("refuses a %s that also moves the client's USDC somewhere else", (step) => {
    const steal = (parts: EnvelopeParts) =>
      (parts.transfer = [scval.address(CLIENT.publicKey()), scval.address(OTHER.publicKey()), scval.i128(5_000_000n)])
    expect(() => check(step, steal)).toThrow(EnvelopeError)
  })

  it("refuses one step presented as another", () => {
    const release = envelopeFor("release", AT.release)
    expect(() => checkStep(release, "approve", AT.approve)).toThrow("release_funds")
  })

  it("refuses a call to a contract that is not the payment's", () => {
    const token = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA"
    for (const step of ["fund", "approve", "release", "dispute"] as const) {
      expect(() => check(step, (parts) => (parts.contract = token)), step).toThrow("calls C")
    }
  })

  it.each([
    ["amount", { amount_usdc: "50" }],
    ["receiver", { roles: { ...payment().roles, receiver: OTHER.publicKey() } }],
    ["resolver", { roles: { ...payment().roles, resolver: OTHER.publicKey() } }],
    ["payment", { id: "pay-other" }],
  ] as [string, Partial<Payment>][])("refuses a contract with another %s, when creating it and when paying", (term, over) => {
    const wrong = (parts: EnvelopeParts) => {
      const escrow = escrowScVal(payment(over))
      if (parts.fn === "fund_escrow") parts.args[1] = escrow
      else parts.args[4] = xdr.ScVal.scvVec([escrow])
    }
    expect(() => check("deploy", wrong)).toThrow(term)
    expect(() => check("fund", wrong)).toThrow(term)
  })

  it.each([
    ["evidence", "ab".repeat(32), "pending"],
    ["the delivered status", "", "delivered"],
  ])("refuses a contract that starts with %s before any delivery", (_, evidence, status) => {
    const delivered = (parts: EnvelopeParts) => {
      const escrow = escrowScVal(payment(), evidence, status)
      if (parts.fn === "fund_escrow") parts.args[1] = escrow
      else parts.args[4] = xdr.ScVal.scvVec([escrow])
    }
    expect(() => check("deploy", delivered)).toThrow("already delivered")
    expect(() => check("fund", delivered)).toThrow("already delivered")
  })

  it("refuses a bigger deposit than the agreed one", () => {
    expect(() => check("fund", (parts) => (parts.args[2] = scval.i128(500_000_000n)))).toThrow("deposit")
  })

  it("refuses contract code that is not on the list of this build", () => {
    const other = (parts: EnvelopeParts) => (parts.args[1] = xdr.ScVal.scvBytes(Buffer.alloc(32, 1)))
    expect(() => check("deploy", other)).toThrow("unknown code")
  })

  it("takes any code without a list, except on mainnet", () => {
    expect(isKnownCode("aa", [], false)).toBe(true)
    expect(isKnownCode("aa", [], true)).toBe(false)
    expect(isKnownCode("aa", ["aa"], true)).toBe(true)
    expect(isKnownCode("bb", ["aa"], false)).toBe(false)
  })

  it("refuses a transaction that comes signed, and text that is not one", () => {
    const xdrText = signedWith(CLIENT, envelopeFor("approve", AT.approve))
    expect(() => checkStep(xdrText, "approve", AT.approve)).toThrow("already signed")
    expect(() => checkStep("AAAA", "approve", AT.approve)).toThrow(EnvelopeError)
  })

  it("knows whether the right account signed this very transaction", () => {
    const tx = check("approve")
    const xdrText = tx.toXDR()
    expect(isSignedBy(signedWith(CLIENT, xdrText), tx, CLIENT.publicKey())).toBe(true)
    expect(isSignedBy(signedWith(OTHER, xdrText), tx, CLIENT.publicKey())).toBe(false)
    const another = signedWith(CLIENT, envelopeFor("dispute", AT.dispute))
    expect(isSignedBy(another, tx, CLIENT.publicKey())).toBe(false)
  })

})
