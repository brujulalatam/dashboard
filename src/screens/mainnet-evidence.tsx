import { useEffect, useState, useRef } from "react"
import { useI18n, type Key } from "@/lib/i18n"
import { sha256 } from "@/lib/evidence"
import {
  cap,
  configuredContract,
  signingEnabled,
  confirm,
  explorer,
  prepare,
  steps,
  submit,
  walletAddress,
  withinLimit,
  xlm,
  type Prepared,
  type Receipt,
  type Wallet,
} from "@/lib/mainnet-evidence"

const sample = "/contracts/brujula-delivery.md"
const storage = "brujula:mainnet:attestation:v1"
type History = { receipts: Receipt[]; pending?: Receipt }
const empty: History = { receipts: [] }

export default function MainnetEvidence() {
  const { t } = useI18n()
  const [source, setSource] = useState("")
  const [wallet, setWallet] = useState<Wallet>("Cosmos Pay")
  const [contract, setContract] = useState(configuredContract)
  const [task, setTask] = useState("brujula-knowledge-search-01")
  const [agent, setAgent] = useState("")
  const [passed, setPassed] = useState(true)
  const customFile = useRef(false)
  const [hash, setHash] = useState("")
  const [history, setHistory] = useState<History>(empty)
  const [quote, setQuote] = useState<Prepared>()
  const [error, setError] = useState<Key>()
  const [busy, setBusy] = useState(false)
  const { receipts, pending } = history
  const spent = receipts.reduce((sum, r) => sum + r.fee, 0)
  const proof = { source, contract, task, agent, hash, passed }

  useEffect(() => {
    let active = true
    void fetch(sample)
      .then(async (r) => {
        if (!r.ok) throw Error()
        return sha256(new Uint8Array(await r.arrayBuffer()))
      })
      .then((value) => {
        if (active && !customFile.current) setHash((old) => old || value)
      })
      .catch(() => {
        if (active && !customFile.current) setError("attestation.hash")
      })
    return () => {
      active = false
    }
  }, [])

  async function run(action: () => Promise<void>) {
    setError(undefined)
    setBusy(true)
    try {
      await action()
    } catch (err) {
      const code = err instanceof Error ? err.message : ""
      setError(
        ([
          "badContract",
          "badTask",
          "badAgent",
          "wallet",
          "network",
          "limit",
          "hash",
          "wasm",
          "signature",
          "pending",
          "failed",
        ].includes(code)
          ? "attestation." + code
          : "attestation.simulation") as Key,
      )
    } finally {
      setBusy(false)
    }
  }
  function save(next: History) {
    localStorage.setItem(storage + source, JSON.stringify(next))
    setHistory(next)
  }
  async function connectWith(name: Wallet) {
    const address = await walletAddress(name, true)
    const saved: History = JSON.parse(localStorage.getItem(storage + address) ?? "null") ?? empty
    setQuote(undefined)
    setHistory(saved)
    if (!contract) setContract(saved.receipts.at(-1)?.contract ?? "")
    setWallet(name)
    setSource(address)
    setAgent((old) => (!old || old === source ? address : old))
  }
  async function check(r: Receipt) {
    try {
      await confirm(r)
    } catch (err) {
      if (err instanceof Error && err.message === "failed") {
        save({ receipts: [...receipts, { ...r, failed: true }] })
        setQuote(undefined)
      }
      throw err
    }
    save({ receipts: [...receipts, r] })
    setQuote(undefined)
  }
  async function sign() {
    if (!signingEnabled || !quote || pending) return
    await navigator.locks.request(storage + source, async () => {
      const current = JSON.parse(localStorage.getItem(storage + source) ?? "null") ?? empty
      if (JSON.stringify(current) !== JSON.stringify(history)) throw Error("pending")
      const receipt = await submit(quote, wallet, spent, (r) => save({ receipts, pending: r }))
      await check(receipt)
    })
  }

  return (
    <div className="page proof-page">
      <section className="workspace-banner is-dark">
        <div className="section-label">Stellar Mainnet · Evidence Attestation</div>
        <h1 className="t-hero">{t("attestation.title")}</h1>
        <p className="t-intro">{t("attestation.intro")}</p>
      </section>
      <section className="card market-detail">
        {!signingEnabled && (
          <p className="market-local" role="status">
            {t("attestation.disabled")}
          </p>
        )}
        <div className="pay-actions">
          {(["Cosmos Pay", "Freighter"] as const).map((name) => (
            <button
              className={source && wallet === name ? "btn-primary" : "btn-ghost"}
              key={name}
              disabled={busy}
              onClick={() => {
                void run(() => connectWith(name))
              }}
            >
              {t("attestation.connect")} · {name}
            </button>
          ))}
        </div>
        {source && <code>{source}</code>}
        <p>
          {t("attestation.budget")} · {xlm(spent)} / {xlm(cap)} XLM
        </p>
        <fieldset className="market-draft" disabled={busy || !!pending} onChange={() => setQuote(undefined)}>
          <label>
            {t("attestation.contract")}
            <input
              className="input"
              placeholder="C…"
              readOnly={!!configuredContract}
              value={contract}
              onChange={(e) => setContract(e.target.value.trim())}
            />
          </label>
          {contract && (
            <a
              className="market-link"
              href={explorer + "contract/" + encodeURIComponent(contract)}
              target="_blank"
              rel="noreferrer"
            >
              Stellar Expert ↗
            </a>
          )}
          <label>
            {t("attestation.task")}
            <input className="input" maxLength={80} value={task} onChange={(e) => setTask(e.target.value)} />
          </label>
          <label>
            {t("attestation.agent")}
            <input
              className="input"
              placeholder="G…"
              value={agent}
              onChange={(e) => setAgent(e.target.value.trim())}
            />
          </label>
          <p>{t("attestation.demo")}</p>
          <a className="market-link" href={sample} download>
            {t("attestation.sample")} ↓
          </a>
          <label>
            {t("attestation.file")}
            <input
              type="file"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (!file) return
                customFile.current = true
                setHash("")
                setQuote(undefined)
                void run(async () => {
                  if (!file.size || file.size > 50000000) throw Error("hash")
                  setHash(await sha256(new Uint8Array(await file.arrayBuffer())))
                })
              }}
            />
          </label>
          <code>SHA-256 · {hash}</code>
          <label>
            {t("attestation.verdict")}{" "}
            <select
              className="input"
              value={String(passed)}
              onChange={(e) => setPassed(e.target.value === "true")}
            >
              <option value="true">{t("attestation.pass")}</option>
              <option value="false">{t("attestation.fail")}</option>
            </select>
          </label>
        </fieldset>
        <div className="pay-box">{steps.map(actionButton)}</div>
        {busy && <p role="status">{t("common.loading")}</p>}
        {error && <p role="alert">{t(error)}</p>}
        {pending && (
          <div className="pay-box">
            <a className="market-link" href={explorer + "tx/" + pending.hash}>
              {pending.hash}
            </a>
            <button className="btn-ghost" disabled={busy} onClick={() => void run(() => check(pending))}>
              {t("attestation.check")}
            </button>
          </div>
        )}
      </section>
      {receipts.length > 0 && (
        <section className="card market-detail">
          <h2 className="t-h2">{t("attestation.history")}</h2>
          {receipts.map((r) => (
            <a
              className="market-link"
              href={explorer + "tx/" + r.hash}
              key={r.hash}
              target="_blank"
              rel="noreferrer"
            >
              {r.failed && t("attestation.failed")} {r.step} · {r.task} · {r.hash} ↗<br />
            </a>
          ))}
        </section>
      )}
    </div>
  )

  function actionButton(step: (typeof steps)[number]) {
    const q = quote?.step === step ? quote : undefined
    const allowed = q && withinLimit(spent, q.fee)
    return (
      <div key={step}>
        <div className="pay-row">
          <div>
            <strong>{t(`attestation.${step}`)}</strong>
            <code>{step}</code>
          </div>
          <button
            className="btn-ghost btn-sm"
            disabled={
              busy ||
              !!pending ||
              !contract ||
              (step !== "attester" && !task.trim()) ||
              (step === "attest" && !agent) ||
              (["attest", "matches_evidence"].includes(step) && !hash)
            }
            onClick={() =>
              void run(async () => {
                setQuote(undefined)
                setQuote(await prepare(step, proof))
              })
            }
          >
            {t("attestation.simulate")}
          </button>
        </div>
        {q && (
          <div className="pay-box">
            <code>
              {t("attestation.result")} · {q.result}
            </code>
            <strong>
              {t("attestation.fee")} · {xlm(q.fee)} XLM
            </strong>
            {!allowed && <p role="alert">{t("attestation.limit")}</p>}
            <button
              className="btn-primary"
              disabled={!signingEnabled || busy || !!pending || !source || !allowed}
              onClick={() => void run(sign)}
            >
              {t("attestation.sign")} · {step}
            </button>
          </div>
        )}
      </div>
    )
  }
}
