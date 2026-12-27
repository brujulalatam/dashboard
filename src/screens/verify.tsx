import { useEffect, useEffectEvent, useRef, useState } from "react"
import { useI18n, type Key } from "@/lib/i18n"
import { useSearchParams } from "@/lib/navigation"
import { EXPLORER_URL } from "@/lib/env"
import { localDemo, testnetPreview,realAgents } from "@/lib/local-demo"
import { contract, configured as escrowConfigured, readEvidence } from "@/lib/evidence-rpc"
import { canonical, parseEvidence, inspectEvidence, decodeZip, type Evidence, type PackageData } from "@/lib/evidence"
import { readPaymentEvidence } from "@/lib/payments/api"
import { readContract } from "@/lib/payments/contract"
import { NETWORK } from "@/lib/payments/network"
import { trustlessWork } from "@/lib/payments/provider"
import { EvidenceFiles } from "@/components/evidence-files"

/** Payments held by Trustless Work have a contract each, and it is named in their evidence. */
const configured = escrowConfigured || trustlessWork
const isPayment = (id: string) => trustlessWork && /^pay-[0-9a-f]{24}$/.test(id)

/**
 * The evidence of a payment, against its own contract. `d.escrow_contract` has to be the one Brújula has for the
 * payment before this: anybody can create a contract with the same id, the agent's key and a hash of their choice.
 */
async function readPaymentRecord(d: Evidence) {
  const record = await readContract(d.escrow_contract)
  if (!record) return []
  if (record.payment !== d.task_id || record.provider !== d.agent.delivery_key) return null
  return [{ handle: d.agent.handle, hash: record.evidence }]
}

type Result = { signature?: string | null; d: Evidence; check: Awaited<ReturnType<typeof inspectEvidence>> }
type Files = { json: string; zip?: Uint8Array<ArrayBuffer> }
function Comparison({ d, check, signature }: Result) {
  const { t } = useI18n()
  const status = check.matches
    ? check.zipHash
      ? "proof.match"
      : "proof.partial"
    : !check.documentMatches
      ? "proof.different"
      : check.archive === false || check.files === false
        ? "proof.zipBad"
        : "proof.different"
  return (
    <section className="pay-box">
      <h2 className="t-h2" role="status" data-match={check.matches}>
        {t(status)}
      </h2>
      <p>
        {t("proof.computed")} ·{" "}
        <strong data-match={check.documentMatches}>
          {t(check.documentMatches ? "proof.yes" : "proof.no")}
        </strong>
        <code>{check.computed}</code>
      </p>
      <p>
        {t("proof.expected")}
        <code>{d.deliverable.sha256}</code>
      </p>
      {check.zipHash && (
        <>
          <p>
            {t("proof.actual")}
            <code>{check.zipHash}</code>
          </p>
          <p>
            {t("proof.contents")} ·{" "}
            <strong data-match={check.files}>{t(check.files ? "proof.yes" : "proof.no")}</strong>
          </p>
        </>
      )}
      <ul>
        {d.deliverable.files.map((f) => (
          <li key={f.path}>
            {f.path} · {f.size} B
          </li>
        ))}
      </ul>
      <p>
        {t("proof.consistency")} · {t(check.verdict ? "proof.yes" : "proof.no")}
      </p>
      <div>
        <strong>
          {t("proof.tests")} · {t(d.verdict === "passed" ? "proof.pass" : "proof.fail")}
        </strong>
        {d.tests.map((test, i) => (
          <p key={i}>
            {test.name} · {t(test.passed ? "proof.pass" : "proof.fail")} · {test.detail}
          </p>
        ))}
      </div>
      {signature !== undefined &&
        (signature ? (
          <a
            className="market-link"
            target="_blank"
            rel="noreferrer"
            href={EXPLORER_URL + "/tx/" + signature}
          >
            {t("proof.signed")} ↗
          </a>
        ) : (
          <p>{t("proof.notSigned")}</p>
        ))}
      <p className="t-small">{t(signature ? "proof.quality" : "proof.limit")}</p>
    </section>
  )
}

export default function VerifyPage() {
  const { t } = useI18n()
  const params = useSearchParams()
  const [task, setTask] = useState(params.get("payment") ?? params.get("task_id") ?? "")
  const [agent, setAgent] = useState(params.get("handle") ?? "")
  const [files, setFiles] = useState<Files>({ json: "" })
  const [error, setError] = useState<Key>()
  const [records, setRecords] = useState<Awaited<ReturnType<typeof readEvidence>>>([])
  const [result, setResult] = useState<Result>()
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)
  const started = useRef(false)
  const outcome = useRef<HTMLElement>(null)
  const jsonInput = useRef<HTMLInputElement>(null)
  const zipInput = useRef<HTMLInputElement>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!busy && records.length) outcome.current?.scrollIntoView({ block: "nearest" })
  }, [records, busy])
  function clear() {
    setRecords([])
    setResult(undefined)
    setError(undefined)
  }
  function reset() {
    clear()
    setVersion((v) => v + 1)
    setFiles({ json: "" })
    setTask("")
    setAgent("")
  }
  async function verify(input: Files, id: string, handle: string) {
    clear()
    setBusy(true)
    try {
      let d = input.json ? parseEvidence(input.json) : undefined
      if (input.zip && !d) return setError("proof.invalid")
      const ofPayment = isPayment(id)
      let known: string | undefined
      if (ofPayment) {
        const found = await readPaymentEvidence(id, AbortSignal.timeout(20000)).catch((e) => (e?.code === "not_found" ? undefined : null))
        if (found === null) return setError("proof.unavailable")
        if (!found) return setError("proof.unknown")
        known = found.contract_id
        if (!d) {
          const json = canonical(found.document)
          d = parseEvidence(json)
          setFiles({ json })
          setAgent(d.agent.handle)
        }
      }
      if (
        d &&
        (d.network !== (ofPayment ? NETWORK : "testnet") ||
          d.escrow_contract !== (ofPayment ? known : contract) ||
          d.task_id !== id ||
          (handle && handle !== d.agent.handle))
      )
        return setError("proof.wrong")
      const rows = await (ofPayment ? readPaymentRecord(d!) : readEvidence(id, AbortSignal.timeout(12000))).catch(
        () => undefined,
      )
      if (rows === null) return setError("proof.wrong")
      if (!rows) return setError("proof.unavailable")
      const selected = handle || d?.agent.handle
      const matches = rows.filter((r) => !selected || r.handle === selected)
      if (!matches.length) return setError("proof.unknown")
      setRecords(matches)
      if (d && matches[0].hash) {
        const check = await inspectEvidence(d, matches[0].hash, input.zip)
        let signature
        // A payment's contract is created without evidence, and then only the delivery key can write it: the
        // ledger already checked that signature.
        if (!localDemo && !ofPayment && check.documentMatches) {
          const { checkSubmission } = await import("@/lib/submit-signature")
          signature = await checkSubmission(d, matches[0].hash, AbortSignal.timeout(15000)).catch(() => null)
        }
        setResult({ d, check, signature })
      }
    } catch {
      setError("proof.invalid")
    } finally {
      setBusy(false)
    }
  }
  async function load(bundle: PackageData, altered = false) {
    const d = parseEvidence(bundle.json)
    const zip = decodeZip(bundle.zip)
    if (altered) zip[42] ^= 1
    const input = { json: bundle.json, zip }
    for (const [ref, file] of [
      [jsonInput, new File([bundle.json], "evidence.json")],
      [zipInput, new File([zip], altered ? "modified.zip" : "delivery.zip")],
    ] as const) {
      if (ref.current && typeof DataTransfer !== "undefined") {
        const transfer = new DataTransfer()
        transfer.items.add(file)
        ref.current.files = transfer.files
      }
    }
    setFiles(input)
    setTask(d.task_id)
    setAgent(d.agent.handle)
    await verify(input, d.task_id, d.agent.handle)
  }
  const initialLookup = useEffectEvent(() => {
    if (started.current || !configured) return
    started.current = true
    if (testnetPreview && !realAgents && task && agent && !params.has("package")) {
      setBusy(true)
      void fetch("/api/testnet-example?" + new URLSearchParams({ task_id: task, handle: agent }), {
        credentials: "omit",
      })
        .then(async (r) => {
          if (!r.ok) throw Error()
          await load(await r.json())
        })
        .catch(() => verify(files, task, agent))
      return
    }
    if ((localDemo || testnetPreview) && params.has("package")) {
      try {
        const key = "proof:" + task + ":" + agent
        const data = sessionStorage.getItem(key)
        sessionStorage.removeItem(key)
        if (data) {
          void load(JSON.parse(data)).catch(() => setError("proof.invalid"))
          return
        }
      } catch {
        setError("proof.invalid")
        return
      }
    }
    if (task && task.length <= 64) void verify(files, task, agent)
  })
  useEffect(() => {
    setReady(true)
    initialLookup()
  }, [])
  async function example(altered: boolean) {
    clear()
    setBusy(true)
    try {
      const response = await fetch(
        testnetPreview
          ? "/api/testnet-example" + (params.has("task_id") ? "?" + params.toString() : "")
          : "http://127.0.0.1:5058/sample-evidence",
        {
          credentials: "omit",
          signal: AbortSignal.timeout(8000),
        },
      )
      if (!response.ok) return setError("proof.noExample")
      await load(await response.json(), altered)
    } catch {
      setError("proof.unavailable")
    } finally {
      setBusy(false)
    }
  }
  async function choose(file: File | undefined, json: boolean) {
    clear()
    setBusy(true)
    const next = json ? { ...files, json: "" } : { ...files, zip: undefined }
    setFiles(next)
    try {
      if (!file) return
      if (!file.size || file.size > (json ? 1000000 : 50000000)) throw Error("Invalid size")
      if (json) {
        const text = await file.text()
        const d = parseEvidence(text)
        setFiles({ ...next, json: text })
        setTask(d.task_id)
        setAgent(d.agent.handle)
      } else setFiles({ ...next, zip: new Uint8Array(await file.arrayBuffer()) })
    } catch {
      setError("proof.invalid")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="page proof-page">
      <section className="workspace-banner is-dark">
        <div className="section-label">{t("verify.kicker")} · {trustlessWork ? "Trustless Work" : "Escrow V2"}</div>
        <h1 className="t-hero">{t("verify.title")}</h1>
        <p className="t-intro">{t("proof.intro")}</p>
      </section>
      {localDemo || (testnetPreview && !realAgents) ? (
        <section className="card market-detail">
          <div className="section-label">{t(testnetPreview ? "proof.live" : "proof.local")}</div>
          <div className="pay-actions">
            {[false, true].map((a) => (
              <button
                key={String(a)}
                disabled={!ready || busy}
                className={a ? "btn-ghost" : "btn-primary"}
                onClick={() => example(a)}
              >
                {t(a ? "proof.altered" : "proof.example")}
              </button>
            ))}
          </div>
        </section>
      ) : (
        !trustlessWork && (
          <a
            className="market-link"
            href={EXPLORER_URL + "/contract/" + contract}
            target="_blank"
            rel="noreferrer"
          >
            Testnet · {contract} ↗
          </a>
        )
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void verify(files, task.trim(), agent.trim())
        }}
      >
        <fieldset disabled={!ready || busy || !configured} className="card market-detail">
          <p>{t(trustlessWork ? "proof.hintPayment" : "proof.hint")}</p>
          <div className="pay-cols">
            <label>
              {t("verify.taskId")}
              <input
                id="v-task"
                className="input"
                required
                maxLength={64}
                value={task}
                placeholder={t("verify.taskIdPlaceholder")}
                onChange={(e) => {
                  clear()
                  setTask(e.target.value)
                }}
              />
            </label>
            <label>
              {t("verify.agentHandle")}
              <input
                className="input"
                value={agent}
                placeholder={t("verify.agentPlaceholder")}
                onChange={(e) => {
                  clear()
                  setAgent(e.target.value)
                }}
              />
            </label>
          </div>
          <div className="pay-cols" key={version}>
            <label>
              {t("proof.json")}
              <input
                ref={jsonInput}
                type="file"
                accept=".json"
                onChange={(e) => choose(e.target.files?.[0], true)}
              />
            </label>
            <label>
              {t("proof.zip")}
              <input
                ref={zipInput}
                type="file"
                accept=".zip"
                onChange={(e) => choose(e.target.files?.[0], false)}
              />
            </label>
          </div>
          {files.json && <EvidenceFiles {...files} />}
          <p className="t-small">{t("proof.privacy")}</p>
          <div className="pay-actions">
            <button disabled={!task.trim() || Boolean(files.zip && !files.json)} className="btn-primary">
              {t(busy ? "common.loading" : files.json ? "proof.run" : "proof.record")}
            </button>
            <button className="btn-ghost" type="button" onClick={reset}>
              {t("proof.clear")}
            </button>
          </div>
        </fieldset>
      </form>
      {(!configured || error) && (
        <p className="card" role="alert">
          {t(!configured ? "proof.config" : error!)}
        </p>
      )}
      {records.length > 0 && (
        <section ref={outcome} className="card market-detail" aria-live="polite">
          {records.map((r) => (
            <div key={r.handle}>
              <strong>
                {r.handle} · {t("proof.anchor")}
              </strong>
              <code>{r.hash ?? t("proof.pending")}</code>
            </div>
          ))}
          {result && isPayment(result.d.task_id) && (
            <a
              className="market-link"
              href={EXPLORER_URL + "/contract/" + result.d.escrow_contract}
              target="_blank"
              rel="noreferrer"
            >
              {t("payment.proof.contract")} · {result.d.escrow_contract} ↗
            </a>
          )}
          {result && <Comparison {...result} />}
        </section>
      )}
    </div>
  )
}
