import { realAgents, testnetPreview } from "@/lib/local-demo"
import { account, prepareBalance } from "@/lib/testnet-payments"
import { TestnetWallet } from "@/components/testnet-wallet"
import { EXPLORER_URL } from "@/lib/env"
import { EvidenceFiles } from "@/components/evidence-files"
import { decodeZip, parseEvidence, inspectEvidence } from "@/lib/evidence"
import { useEffect, useState } from "react"
import { useI18n } from "@/lib/i18n"
import { Link } from "@/components/link"
import { Loading } from "@/components/ui/states"
import { useCatalogue } from "@/lib/use-catalogue"
import { displayPrice, type Listing } from "@/lib/registry"
import { allowed, units, type Order, type Action } from "@/lib/escrow-demo"
import { confirmTerms, ledger, simulate, type Ledger } from "@/lib/escrow-client"

const money = (v: bigint) => displayPrice(String(v)) + " USDC"
function usePayments() {
  const [data, setData] = useState<Ledger>()
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState("")
  async function run(fn?: () => Promise<void>) {
    setBusy(true)
    setError("")
    try {
      if (fn) {
        await fn()
        window.dispatchEvent(new Event("escrow:changed"))
      }
      setData(await ledger())
    } catch (e) {
      setError((e as Error).message || "error")
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    function sync() {
      setData(undefined)
      void run()
    }
    sync()
    if (testnetPreview) {
      window.addEventListener("lab:wallet", sync)
      return () => window.removeEventListener("lab:wallet", sync)
    }
  }, [])
  const { t } = useI18n()
  const feedback =
    testnetPreview && error === "account" && !account() ? (
      <TestnetWallet />
    ) : error ? (
      <div role="alert">
        {testnetPreview ? (
          <>
            <p>
              {t(
                error === "auth"
                  ? "live.auth"
                  : error === "remote"
                    ? "live.error"
                    : error === "proof"
                      ? "live.proof"
                      : error === "deployment"
                        ? "live.offline"
                        : error === "network"
                          ? "auth.testnetOnly"
                          : error === "cancel"
                            ? "lab.cancel"
                            : error === "missing"
                              ? "lab.missing"
                              : error === "account"
                                ? "lab.account"
                                : "lab.error",
              )}
            </p>
            <TestnetWallet />
          </>
        ) : (
          t("pay.error")
        )}{" "}
        <Link href="/escrows">{t("pay.payments")}</Link>{" "}
        <button type="button" className="btn-ghost" onClick={() => run()}>
          {t("common.retry")}
        </button>
      </div>
    ) : busy ? (
      <Loading />
    ) : null
  return { data, busy, run, feedback, error }
}
export function Checkout({ agent, task }: { agent: Listing; task: string }) {
  const { t } = useI18n()
  const { skills } = useCatalogue()
  const { data, busy, run, feedback, error } = usePayments()
  const [prices, setPrices] = useState<Record<string, string>>({
    [agent.id]: displayPrice(agent.record!.max_price),
  })
  const [deadline, setDeadline] = useState(3600)
  const [review, setReview] = useState(86400)
  const [choice, setChoice] = useState("")
  const [summary, setSummary] = useState(false)
  const options = skills.filter((s) => s.available && s.id !== agent.id)
  const team = [agent, ...options.filter((s) => s.id in prices)]
  const arbiters = agent.record!.arbiters.filter((a) => team.every((s) => s.record!.arbiters.includes(a)))
  const arbiter = arbiters.includes(choice) ? choice : arbiters[0]
  const shares = team.map((s) => ({ handle: s.id, amount_usdc: prices[s.id].replace(",", ".") }))
  const total = shares.reduce((sum, s) => sum + units(s.amount_usdc), 0n)
  const valid =
    data &&
    arbiter &&
    team.length === Object.keys(prices).length &&
    total <= units(data.balance) &&
    shares.every(
      (s, i) => units(s.amount_usdc) > 0n && units(s.amount_usdc) <= BigInt(team[i].record!.max_price),
    )
  async function sign() {
    const id = await confirmTerms({
      task: task.trim(),
      shares,
      arbiter,
      deadline_seconds: deadline,
      review_window_seconds: review,
    })
    window.location.assign("/escrows#" + id)
  }
  return (
    <section className="pay-box">
      <div className="section-label">
        {t(realAgents ? "live.label" : testnetPreview ? "lab.label" : "pay.local")}
      </div>
      <h3 className="t-h2">{t("pay.terms")}</h3>
      {data && (
        <p>
          {t("pay.available")} · {money(units(data.balance))}
        </p>
      )}
      {testnetPreview && data && units(data.balance) < 2000000n && (
        <div>
          {data.activated ? (
            <>
              <p className="t-small">{t("lab.swap")}</p>
              <button disabled={busy} className="btn-ghost" onClick={() => run(prepareBalance)}>
                {t("lab.prepare")}
              </button>
            </>
          ) : (
            <>
              <p>{t("lab.activate")}</p>
              <button disabled={busy} className="btn-ghost" onClick={() => run()}>
                {t("common.retry")}
              </button>
            </>
          )}
        </div>
      )}
      {!summary && options.length > 0 && (
        <details>
          <summary>{t("pay.team")}</summary>
          <div className="pay-actions">
            {options.map((s) => (
              <label key={s.id}>
                <input
                  type="checkbox"
                  checked={s.id in prices}
                  onChange={(e) => {
                    const next = { ...prices }
                    if (e.target.checked) next[s.id] = displayPrice(s.record!.max_price)
                    else delete next[s.id]
                    setPrices(next)
                  }}
                />{" "}
                {s.name}
              </label>
            ))}
          </div>
        </details>
      )}
      {summary && <p className="pay-task">{task}</p>}
      {team.map((s) => (
        <label key={s.id} className="pay-row">
          <span>
            {s.name} · {t("pay.amount")}
            <small>
              {t("market.max")} {money(BigInt(s.record!.max_price))}
            </small>
          </span>
          {summary ? (
            <strong>{prices[s.id]} USDC</strong>
          ) : (
            <input
              className="input"
              inputMode="decimal"
              value={prices[s.id]}
              onChange={(e) => setPrices({ ...prices, [s.id]: e.target.value })}
            />
          )}
        </label>
      ))}
      <div className="pay-cols">
        {(
          [
            ["pay.delivery", deadline, setDeadline],
            ["pay.review", review, setReview],
          ] as const
        ).map(([key, value, change]) => (
          <label key={key}>
            {t(key)}
            <select
              className="input"
              disabled={summary}
              value={value}
              onChange={(e) => change(Number(e.target.value))}
            >
              {[1, 6, 24, 48, 72].map((n) => (
                <option key={n} value={n * 3600}>
                  {t("pay.day", { n })}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <label>
        {t("pay.arbiter")}
        <select
          disabled={summary}
          className="input"
          value={arbiter ?? ""}
          onChange={(e) => setChoice(e.target.value)}
        >
          {arbiters.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </label>
      {realAgents && <p className="t-small">{t("live.notice")}</p>}
      {summary && (
        <>
          <code>{arbiter}</code>
          <p className="t-small">{t("pay.notice")}</p>
        </>
      )}
      {testnetPreview && data && (
        <p className="t-small">
          <code style={{ overflowWrap: "anywhere" }}>{account()}</code> · {t("lab.funds")}
        </p>
      )}
      {data && !valid && <p role="alert">{t("pay.invalid")}</p>}
      {feedback}
      <div className="pay-row">
        <strong>
          {t("pay.total")} · {valid ? money(total) : "—"}
        </strong>
        <div className="pay-actions">
          {summary && (
            <button className="btn-ghost" disabled={busy} onClick={() => setSummary(false)}>
              {t("pay.edit")}
            </button>
          )}
          <button
            className="btn-primary"
            disabled={busy || !!error || !valid || !task.trim()}
            onClick={() => (summary ? run(sign) : setSummary(true))}
          >
            {t(summary ? (testnetPreview ? "lab.sign" : "pay.sign") : "pay.check")}
          </button>
        </div>
      </div>
    </section>
  )
}

function Evidence({ delivery, task }: { task: string; delivery: Order["deliveries"][number] }) {
  const { t } = useI18n()
  const [ok, setOk] = useState<boolean>()
  useEffect(() => {
    Promise.resolve()
      .then(() =>
        inspectEvidence(parseEvidence(delivery.json), delivery.evidence_hash, decodeZip(delivery.zip)),
      )
      .then((v) => setOk(v.matches))
      .catch(() => setOk(false))
  }, [delivery.json, delivery.zip, delivery.evidence_hash])
  return (
    <details>
      <summary>
        {delivery.handle} ·{" "}
        {t(
          ok === undefined
            ? "common.loading"
            : ok
              ? realAgents
                ? "live.checked"
                : "pay.proof"
              : "pay.mismatch",
        )}
      </summary>
      <pre className="pay-task">{delivery.output}</pre>
      <code>{delivery.evidence_hash}</code>
      <EvidenceFiles json={delivery.json} zip={decodeZip(delivery.zip)} />
      <Link
        className="market-link"
        href={"/verify?" + new URLSearchParams({ task_id: task, handle: delivery.handle, package: "1" })}
        onClick={() => {
          try {
            sessionStorage.setItem(
              "proof:" + task + ":" + delivery.handle,
              JSON.stringify({ json: delivery.json, zip: delivery.zip }),
            )
          } catch {
            /* Download links remain available. */
          }
        }}
      >
        {t("proof.open")} →
      </Link>
    </details>
  )
}

function Payment({ o, busy, run }: { o: Order; busy: boolean; run: ReturnType<typeof usePayments>["run"] }) {
  const { t, lang } = useI18n()
  const [action, setAction] = useState<Action>()
  const [reason, setReason] = useState("")
  const [refund, setRefund] = useState("0")
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    setSeconds(0)
    const start = Date.now()
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [o])
  const now = o.now + seconds
  const actions = allowed({ ...o, now }).filter(
    (a) => !realAgents || o.deliveries.length === o.shares.length || !["approve", "settle_team"].includes(a),
  )
  const due = o.status === "Funded" ? o.deadline_unix : o.closes
  const open = ["Funded", "Submitted", "Disputed"].includes(o.status)
  const current = action && actions.includes(action) ? action : undefined
  const amount = refund.replace(",", ".")
  return (
    <article id={o.task_id} className="card market-detail">
      <div className="pay-row">
        <div className="section-label">{t(("pay." + o.status) as `pay.${Order["status"]}`)}</div>
        <strong>{money(units(o.amount_usdc))}</strong>
      </div>
      <h2 className="t-h2">{o.shares.map((s) => s.handle).join(" + ")}</h2>
      <p className="pay-task">{o.task}</p>
      {open && (
        <p>
          {now >= due ? t("pay.expired") : t("pay.until") + " · " + new Date(due * 1000).toLocaleString(lang)}
        </p>
      )}
      {o.deliveries.map((d) => (
        <Evidence task={o.task_id} key={d.handle} delivery={d} />
      ))}
      {!open && (
        <p>
          {t("pay.return")} · {displayPrice(String(units(o.refund)))}
        </p>
      )}
      <Link className="market-link" href={"/dashboard?task_id=" + encodeURIComponent(o.task_id)}>
        {t("activity.view")} →
      </Link>
      <details>
        <summary>{t(testnetPreview ? "lab.history" : "pay.history")}</summary>
        <div className="pay-box">
          <code>{o.task_id}</code>
          {o.shares.map((s, i) => (
            <p key={s.handle}>
              {s.handle} · {s.amount_usdc} USDC {o.payouts && " → " + money(units(o.payouts[i]))}
            </p>
          ))}
          <p>
            {t("pay.delivery")} ·{" "}
            {testnetPreview ? Math.round(o.deadline_seconds / 3600) : o.deadline_seconds / 3600} h ·{" "}
            {t("pay.review")} · {o.review_window_seconds / 3600} h
          </p>
          <p>
            {t("pay.arbiter")} · {o.arbiter}
          </p>
          {o.reason && (
            <code>
              {t("pay.reason")} · SHA-256 · {o.reason}
            </code>
          )}
          {o.history.map((h) =>
            testnetPreview ? (
              <a
                className="market-link"
                key={h}
                href={EXPLORER_URL + "/tx/" + encodeURIComponent(h)}
                target="_blank"
                rel="noreferrer"
              >
                <code>{h}</code> ↗
              </a>
            ) : (
              <code key={h}>{h}</code>
            ),
          )}
        </div>
      </details>
      {current ? (
        <section className="pay-box">
          <strong>
            {t(`pay.${current}`)} · {money(units(o.amount_usdc))}
          </strong>
          {current === "reject" && (
            <label>
              {t("pay.reason")}
              <textarea
                className="input"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
          )}
          <div className="pay-actions">
            <button className="btn-ghost" disabled={busy} onClick={() => setAction(undefined)}>
              {t("pay.cancel")}
            </button>
            <button
              className="btn-primary"
              disabled={busy || (current === "reject" && !reason.trim())}
              onClick={() =>
                run(async () => {
                  await confirmTerms({ id: o.task_id, action: current, reason })
                  setAction(undefined)
                })
              }
            >
              {t("pay.confirm")}
            </button>
          </div>
        </section>
      ) : (
        <div className="pay-actions">
          {((o.status === "Funded" && now < due) ||
            (testnetPreview &&
              (o.status === "Submitted" ||
                (realAgents && ["Released", "Disputed", "Resolved"].includes(o.status))) &&
              o.deliveries.length !== o.shares.length)) && (
            <button
              className="btn-primary"
              disabled={busy}
              onClick={() => run(() => simulate(o.task_id, "execute"))}
            >
              {t(
                realAgents
                  ? o.status !== "Funded"
                    ? "live.download"
                    : "live.execute"
                  : testnetPreview
                    ? "lab.execute"
                    : "pay.execute",
              )}
            </button>
          )}
          {actions.map((a) => (
            <button
              key={a}
              disabled={busy}
              className={a === "reject" ? "btn-ghost" : "btn-primary"}
              onClick={() => setAction(a)}
            >
              {t(`pay.${a}`)}
            </button>
          ))}
          {!testnetPreview && o.status === "Disputed" && now < due && (
            <>
              <label>
                {t("pay.return")}
                <input
                  className="input"
                  inputMode="decimal"
                  value={refund}
                  onChange={(e) => setRefund(e.target.value)}
                />
              </label>
              <button
                className="btn-primary"
                disabled={busy || units(amount) < 0n || units(amount) > units(o.amount_usdc)}
                onClick={() => run(() => simulate(o.task_id, "simulate-arbiter", amount))}
              >
                {t("pay.decision")}
              </button>
            </>
          )}
          {!testnetPreview && open && now <= due && (
            <button
              disabled={busy}
              title={t("pay.clock")}
              className="btn-ghost"
              onClick={() => run(() => simulate(o.task_id, "advance"))}
            >
              {t("pay.advance")}
            </button>
          )}
        </div>
      )}
    </article>
  )
}

export default function LocalPayments() {
  const { t } = useI18n()
  const { data, busy, run, feedback } = usePayments()
  const orders = data?.escrows ?? []
  const locked = orders.reduce((n, o) => n + (o.payouts ? 0n : units(o.amount_usdc)), 0n)
  const paid = orders.flatMap((o) => o.payouts ?? []).reduce((n, p) => n + units(p), 0n)
  return (
    <div className="page catalogue">
      <div className="pay-row">
        <h1 className="t-h2">{t("pay.payments")}</h1>
        <Link className="market-link" href="/agentes">
          {t("pay.new")} →
        </Link>
      </div>
      <p className="market-local">
        {t(realAgents ? "live.label" : testnetPreview ? "lab.label" : "pay.local")}
      </p>
      {feedback}
      {data && (
        <>
          <div className="card market-detail">
            <dl className="market-numbers">
              <div>
                <dt>{t("pay.available")}</dt>
                <dd>{money(units(data.balance))}</dd>
              </div>
              <div>
                <dt>{t("pay.locked")}</dt>
                <dd>{money(locked)}</dd>
              </div>
              <div>
                <dt>{t("pay.paid")}</dt>
                <dd>{money(paid)}</dd>
              </div>
            </dl>
          </div>
          {!orders.length && <p>{t("escrows.empty")}</p>}
          {orders.map((o) => (
            <Payment key={o.task_id} o={o} busy={busy} run={run} />
          ))}
        </>
      )}
    </div>
  )
}
