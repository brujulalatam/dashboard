/**
 * One payment on screen: its state, what is happening to it now, and what the
 * client can do next. The hire screen and the payments screen share it, so a
 * page closed halfway goes on from the same place when it is opened again.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { readActiveEscrow, setActiveEscrow, type EscrowStage } from "@/lib/active-escrow"
import { forgetCachedBalance } from "@/lib/balance-cache"
import { PaymentError, readPayment, runAgent } from "@/lib/payments/api"
import { signStep, type SignPhase } from "@/lib/payments/sign"
import { CLOSED, type Payment, type Step, type WorkStage } from "@/lib/payments/types"

export type Activity =
  | { kind: "idle" }
  /** `n` of `of`: hiring takes two signatures, and paying another two. */
  | { kind: "signing"; step: Step; phase: SignPhase; n: number; of: number }
  | { kind: "working"; stage: WorkStage }

const IDLE: Activity = { kind: "idle" }

/** The signatures of each stretch, in order. */
const HIRE: readonly Step[] = ["deploy", "fund"]
const PAY: readonly Step[] = ["approve", "release"]

/** What the client still has to sign in this stretch, from where the payment is. */
export function stepsLeft(payment: Payment): readonly Step[] {
  switch (payment.status) {
    case "draft": return HIRE
    case "deployed": return HIRE.slice(1)
    case "delivered": return PAY
    case "approved": return PAY.slice(1)
    default: return []
  }
}

export function paymentHref(id: string): string {
  return `/escrows?payment=${encodeURIComponent(id)}`
}

const STAGE: Partial<Record<Payment["status"], EscrowStage>> = {
  funded: "working",
  delivered: "review",
  approved: "review",
  released: "settled",
  disputed: "disputed",
  resolved: "settled",
}

/** Keep the bar that follows the client across screens in step with this payment. */
function follow(payment: Payment): void {
  const stage = payment.outcome === "refunded" ? "refunded" : STAGE[payment.status]
  const current = readActiveEscrow()
  if (!stage) return
  // An old payment opened to read it does not bring its bar back.
  if (CLOSED.has(payment.status) && current?.taskId !== payment.id) return
  setActiveEscrow({
    taskId: payment.id,
    agent: payment.agent,
    amount: payment.amount_usdc,
    stage,
    href: paymentHref(payment.id),
    startedAt: payment.created_at * 1000,
  })
}

/** What the client agreed to when they hired: no later answer of the API can change it. */
function sameTerms(agreed: Payment, next: Payment): boolean {
  const same = (key: "id" | "agent" | "client" | "amount_usdc") => agreed[key] === next[key]
  const roles = Object.keys(agreed.roles) as (keyof Payment["roles"])[]
  return (
    same("id") && same("agent") && same("client") && same("amount_usdc") &&
    roles.every((role) => agreed.roles[role] === next.roles[role]) &&
    (agreed.contract_id === null || agreed.contract_id === next.contract_id)
  )
}

const POLL_WORKING_MS = 5_000
const POLL_DISPUTED_MS = 30_000

function asPaymentError(error: unknown): PaymentError {
  return error instanceof PaymentError ? error : new PaymentError("server", error instanceof Error ? error.message : String(error))
}

export function usePayment(initial: Payment) {
  const [payment, setPayment] = useState(initial)
  const [activity, setActivity] = useState<Activity>(IDLE)
  const [error, setError] = useState<PaymentError | null>(null)
  const latest = useRef(initial)
  /** One thing at a time: a double click must not open the wallet twice. */
  const busy = useRef(false)
  const left = useRef(false)
  const stream = useRef<AbortController | null>(null)

  const show = useCallback((next: Payment) => {
    if (!sameTerms(latest.current, next)) {
      throw new PaymentError("terms_changed", `The terms of ${latest.current.id} changed`)
    }
    // The deposit left the wallet, or some of it came back.
    if (next.status !== latest.current.status && (next.status === "funded" || next.status === "resolved")) {
      forgetCachedBalance(next.client)
    }
    latest.current = next
    if (left.current) return
    setPayment(next)
    follow(next)
  }, [])

  useEffect(() => {
    left.current = false
    follow(latest.current)
    return () => {
      left.current = true
      stream.current?.abort()
    }
  }, [])

  const refresh = useCallback(async () => {
    show(await readPayment(latest.current.id))
  }, [show])

  const exclusive = useCallback(
    async (run: () => Promise<void>) => {
      if (busy.current) return
      busy.current = true
      setError(null)
      try {
        await run()
      } catch (failure) {
        if (left.current) return
        setError(asPaymentError(failure))
        // It may have reached the ledger anyway: show what is there.
        await refresh().catch(() => undefined)
      } finally {
        busy.current = false
        if (!left.current) setActivity(IDLE)
      }
    },
    [refresh],
  )

  const work = useCallback(async () => {
    setActivity({ kind: "working", stage: "working" })
    const controller = new AbortController()
    stream.current = controller
    try {
      const done = await runAgent(
        latest.current.id,
        (event) => {
          if (event.type === "log" && event.data?.stage && !left.current) {
            setActivity({ kind: "working", stage: event.data.stage })
          }
        },
        controller.signal,
      )
      if (done) return show(done)
    } catch (failure) {
      if (left.current) return
      // Another tab, or the server itself, already started it: follow along.
      if (!(failure instanceof PaymentError) || !["already_started", "busy"].includes(failure.code)) throw failure
    }
    await refresh()
  }, [refresh, show])

  const sign = useCallback(
    async (steps: readonly Step[], of: number, reason?: string) => {
      for (const [i, step] of steps.entries()) {
        const n = of - steps.length + i + 1
        const next = await signStep(
          latest.current,
          step,
          (phase) => !left.current && setActivity({ kind: "signing", step, phase, n, of }),
          reason,
        )
        show(next)
        if (left.current) return
      }
    },
    [show],
  )

  /** Sign what is left of hiring, then have the agent start. */
  const hire = useCallback(
    () =>
      exclusive(async () => {
        await sign(stepsLeft(latest.current), HIRE.length)
        if (latest.current.status === "funded" && !left.current) await work()
      }),
    [exclusive, sign, work],
  )

  /** Approve the delivery and release the money. */
  const pay = useCallback(
    () => exclusive(() => sign(stepsLeft(latest.current), PAY.length)),
    [exclusive, sign],
  )

  const dispute = useCallback((reason: string) => exclusive(() => sign(["dispute"], 1, reason)), [exclusive, sign])

  const { status, work: progress, stale } = payment
  // Paid, and nobody started the agent: the page was closed right after the deposit.
  const waiting = status === "funded" && progress === "waiting" && !error
  useEffect(() => {
    if (waiting) void exclusive(work)
  }, [waiting, exclusive, work])

  // The server moves these by itself. While this page signs or listens, it has nothing to ask.
  const every =
    activity.kind !== "idle" ? 0
    : status === "funded" ? POLL_WORKING_MS
    : status === "disputed" || stale ? POLL_DISPUTED_MS
    : 0
  useEffect(() => {
    if (!every) return
    const timer = window.setInterval(() => {
      if (!busy.current && !document.hidden) void refresh().catch(() => undefined)
    }, every)
    return () => window.clearInterval(timer)
  }, [every, refresh])

  return { payment, activity, error, hire, pay, dispute }
}

export type PaymentControls = ReturnType<typeof usePayment>
