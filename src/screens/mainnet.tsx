/**
 * /mainnet: Brújula's v2 contracts on Stellar mainnet, driven from the
 * browser.
 *
 * See docs/mainnet.md for signed registry actions and free lookups.
 * Brújula's servers take no part: the page needs no session and no API.
 */

import { useCallback, useEffect, useState, type ReactNode, type SyntheticEvent } from "react"
import { useI18n, type Key } from "@/lib/i18n"
import { MAINNET, accountUrl, contractUrl, txUrl } from "@/lib/mainnet/config"
import type { ConnectedWallet, WalletChoice } from "@/lib/mainnet/wallet"
import {
  ACCOUNT,
  HANDLE,
  TASK_ID,
  escrowActions,
  fromUnits,
  newTaskId,
  rememberEscrow,
  rememberedEscrows,
  toUnits,
  type Agent,
  type Escrow,
} from "@/lib/mainnet/model"
import type { Invoked } from "@/lib/mainnet/soroban"

type Section = "wallet" | "agent" | "hire" | "escrows"
type Tone = "info" | "ok" | "error"
type Notice = { tone: Tone; text: string; hash?: string }

/** A form value the page refuses before asking the wallet; `key` says why. */
class Invalid extends Error {
  constructor(readonly key: Key) {
    super(key)
  }
}

/** Any existing account frames a read; nothing is charged. Circle's USDC issuer. */
const READER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"

const contracts = () => import("@/lib/mainnet/contracts")
const short = (id: string) => `${id.slice(0, 6)}…${id.slice(-6)}`
const list = (value: string) =>
  value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)

export default function MainnetPage() {
  const { t, lang } = useI18n()
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null)
  const [choices, setChoices] = useState<WalletChoice[] | null>(null)
  const [balance, setBalance] = useState<string | null>(null)
  const [busy, setBusy] = useState<Section | null>(null)
  const [notices, setNotices] = useState<Partial<Record<Section, Notice>>>({})

  const say = useCallback((section: Section, tone: Tone, text: string, hash?: string) => {
    setNotices((all) => ({ ...all, [section]: { tone, text, hash } }))
  }, [])

  /** The reason a call failed, in the person's words. */
  const explain = useCallback(
    (error: unknown, contract: "registry" | "escrow"): string => {
      if (error instanceof Invalid) return t(error.key)
      const message = error instanceof Error ? error.message : String(error)
      const code = /Error\(Contract, #(\d+)\)/.exec(message)?.[1]
      if (code) {
        const key = `mainnet.err.${contract}.${code}` as Key
        const text = t(key)
        if (text !== key) return text
      }
      if (/reject|declin|denied|cancel/i.test(message)) return t("mainnet.rejected")
      return t("mainnet.failed", { reason: message.slice(0, 240) })
    },
    [t],
  )

  const refreshBalance = useCallback(async (address: string) => {
    try {
      setBalance(fromUnits(await (await contracts()).usdcBalance(address)))
    } catch {
      setBalance(null)
    }
  }, [])

  /** Signs and sends one call, saying where it is at in `section`. */
  const run = useCallback(
    async (
      section: Section,
      contract: "registry" | "escrow",
      call: (w: ConnectedWallet, onSent: (hash: string) => void) => Promise<Invoked>,
      after?: (w: ConnectedWallet, result: Invoked) => void | Promise<void>,
    ) => {
      if (busy) return
      if (!wallet) return say(section, "error", t("mainnet.connectFirst"))
      setBusy(section)
      say(section, "info", t("mainnet.confirmIn", { wallet: wallet.name }))
      let submitted: string | undefined
      try {
        const result = await call(wallet, (hash) => {
          submitted = hash
          say(section, "info", t("mainnet.sent"), hash)
        })
        say(section, "ok", t("mainnet.done"), result.hash)
        await after?.(wallet, result)
        void refreshBalance(wallet.address)
      } catch (error) {
        say(section, "error", explain(error, contract), submitted)
      } finally {
        setBusy(null)
      }
    },
    [busy, wallet, say, t, explain, refreshBalance],
  )

  // ── Wallet ──────────────────────────────────────────────────────────────

  async function findWallets() {
    setChoices(null)
    say("wallet", "info", t("mainnet.searching"))
    try {
      const { availableWallets } = await import("@/lib/mainnet/wallet")
      const found = await availableWallets()
      if (found.length === 0) return say("wallet", "error", t("mainnet.noWallet"))
      if (found.length === 1) return pickWallet(found[0])
      setChoices(found)
      say("wallet", "info", t("mainnet.pickWallet"))
    } catch (error) {
      say(
        "wallet",
        "error",
        t("mainnet.failed", {
          reason: error instanceof Error ? error.message : String(error),
        }),
      )
    }
  }

  async function pickWallet(choice: WalletChoice) {
    setChoices(null)
    setBusy("wallet")
    say("wallet", "info", t("mainnet.confirmIn", { wallet: choice.name }))
    try {
      const { connectWallet } = await import("@/lib/mainnet/wallet")
      const connected = await connectWallet(choice)
      if (editing && connected.address !== wallet?.address) cancelEdit()
      setWallet(connected)
      setNotices({})
      void refreshBalance(connected.address)
    } catch (error) {
      say("wallet", "error", explain(error, "registry"))
    } finally {
      setBusy(null)
    }
  }

  // ── Agent (owner) ───────────────────────────────────────────────────────

  const blank = {
    handle: "",
    payout: "",
    deliveryKey: "",
    maxPrice: "1",
    arbiters: "",
    url: "https://agentbrujula.com",
    capabilities: "research",
    modelTier: "standard",
    maxTokens: "4096",
  }
  const [form, setForm] = useState(blank)
  const field = (name: keyof typeof form) => ({
    value: form[name],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [name]: e.target.value })),
  })
  /** The handle whose terms the form is changing (`update`), or null to register a new agent. */
  const [editing, setEditing] = useState<string | null>(null)
  const [agentQuery, setAgentQuery] = useState("")
  const [agent, setAgent] = useState<Agent | null | undefined>(undefined)
  const [offer, setOffer] = useState<string | null>(null)
  const [newOwner, setNewOwner] = useState("")

  async function lookUpAgent(handle: string) {
    if (!HANDLE.test(handle)) throw new Invalid("mainnet.invalidHandle")
    return (await contracts()).readAgent(handle, wallet?.address ?? READER)
  }

  /** Reads the agent and any pending offer, and shows them. */
  async function loadAgent(handle: string) {
    const found = await lookUpAgent(handle)
    setAgent(found)
    setOffer(found ? await (await contracts()).readProposedOwner(handle, wallet?.address ?? READER) : null)
  }

  async function showAgent(event?: SyntheticEvent) {
    event?.preventDefault()
    try {
      await loadAgent(agentQuery.trim())
    } catch (error) {
      setAgent(undefined)
      say("agent", "error", explain(error, "registry"))
    }
  }

  /** The profile in the form, checked the way the registry checks it. */
  function profileFromForm(owner: string) {
    const payout = form.payout.trim() || owner
    const arbiters = list(form.arbiters)
    if (![payout, form.deliveryKey.trim(), ...arbiters].every((a) => ACCOUNT.test(a)) || !arbiters.length)
      throw new Invalid("mainnet.invalidAccount")
    let maxPrice: bigint
    try {
      maxPrice = toUnits(form.maxPrice)
    } catch {
      throw new Invalid("mainnet.invalidAmount")
    }
    return {
      payout,
      deliveryKey: form.deliveryKey.trim(),
      maxPrice,
      arbiters,
      url: form.url.trim(),
      capabilities: list(form.capabilities),
      modelTier: form.modelTier.trim(),
      maxTokens: Number(form.maxTokens) || 0,
    }
  }

  /** register (a new agent) or update (the one in `editing`). */
  function saveAgent(event: SyntheticEvent) {
    event.preventDefault()
    const handle = (editing ?? form.handle).trim()
    void run(
      "agent",
      "registry",
      async (w, onSent) => {
        if (!HANDLE.test(handle)) throw new Invalid("mainnet.invalidHandle")
        const c = await contracts()
        const profile = profileFromForm(w.address)
        return editing
          ? c.updateAgent(w.address, handle, profile, w.sign, onSent)
          : c.registerAgent(w.address, handle, profile, w.sign, onSent)
      },
      async () => {
        setEditing(null)
        setAgentQuery(handle)
        await loadAgent(handle).catch(() => undefined)
      },
    )
  }

  function startEdit(target: Agent) {
    if (!wallet || wallet.address !== target.owner) return say("agent", "error", t("mainnet.notOwner"))
    setEditing(target.handle)
    setForm({
      handle: target.handle,
      payout: target.payout,
      deliveryKey: target.deliveryKey,
      maxPrice: fromUnits(target.maxPrice),
      arbiters: target.arbiters.join(", "),
      url: target.url,
      capabilities: target.capabilities.join(", "),
      modelTier: target.modelTier,
      maxTokens: String(target.maxTokens),
    })
    document.getElementById("agent-form")?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  function cancelEdit() {
    setEditing(null)
    setForm(blank)
  }

  function toggleAgent(target: Agent) {
    if (!wallet || wallet.address !== target.owner) return say("agent", "error", t("mainnet.notOwner"))
    void run(
      "agent",
      "registry",
      async (w, onSent) => (await contracts()).setAgentActive(w.address, target.handle, !target.active, w.sign, onSent),
      () => loadAgent(target.handle).catch(() => undefined),
    )
  }

  function renewAgent(handle: string) {
    void run("agent", "registry", async (w, onSent) =>
      (await contracts()).extendAgentTtl(w.address, handle, w.sign, onSent),
    )
  }

  function verifyRecord(handle: string) {
    void run(
      "agent",
      "registry",
      async (w, onSent) => (await contracts()).verifyAgent(w.address, handle, w.sign, onSent),
      async (_, result) => {
        // Keep the confirmed hash even if the RPC omitted the return value.
        try {
          const record = (await contracts()).decodeAgent(result.returnValue)
          if (record.handle !== handle) throw new Error("Unexpected agent")
          setAgent(record)
          say("agent", "ok", t("mainnet.recordConfirmed", { handle }), result.hash)
        } catch {
          say("agent", "info", t("mainnet.recordUnavailable"), result.hash)
        }
      },
    )
  }

  /** propose_owner: offer the agent to `to`; offering it to the owner withdraws the offer. */
  function offerAgent(target: Agent, to: string) {
    void run(
      "agent",
      "registry",
      async (w, onSent) => {
        if (!ACCOUNT.test(to)) throw new Invalid("mainnet.invalidAccount")
        return (await contracts()).proposeOwner(w.address, target.handle, to, w.sign, onSent)
      },
      async () => {
        setNewOwner("")
        await loadAgent(target.handle).catch(() => undefined)
      },
    )
  }

  function acceptAgent(target: Agent) {
    void run(
      "agent",
      "registry",
      async (w, onSent) => (await contracts()).acceptOwner(w.address, target.handle, w.sign, onSent),
      () => loadAgent(target.handle).catch(() => undefined),
    )
  }

  // ── Hire (client) ───────────────────────────────────────────────────────

  const [hire, setHire] = useState({
    handle: "",
    amount: "0.05",
    arbiter: "",
    deadline: "60",
    review: "60",
  })
  const hireField = (name: keyof typeof hire) => ({
    value: hire[name],
    onChange: (e: { target: { value: string } }) => setHire((h) => ({ ...h, [name]: e.target.value })),
  })
  const [hireAgent, setHireAgent] = useState<Agent | null>(null)

  async function loadHireAgent() {
    try {
      const found = await lookUpAgent(hire.handle.trim())
      setHireAgent(found)
      if (found && !found.arbiters.includes(hire.arbiter)) setHire((h) => ({ ...h, arbiter: found.arbiters[0] ?? "" }))
      if (!found) say("hire", "error", t("mainnet.noAgent"))
    } catch (error) {
      setHireAgent(null)
      say("hire", "error", explain(error, "registry"))
    }
  }

  function lock(event: SyntheticEvent) {
    event.preventDefault()
    const taskId = { current: "" }
    void run(
      "hire",
      "escrow",
      async (w, onSent) => {
        const handle = hire.handle.trim()
        if (!HANDLE.test(handle)) throw new Invalid("mainnet.invalidHandle")
        if (!ACCOUNT.test(hire.arbiter.trim())) throw new Invalid("mainnet.invalidAccount")
        const deadline = Number(hire.deadline)
        const review = Number(hire.review)
        if (!(deadline >= 2) || !(review >= 2)) throw new Invalid("mainnet.invalidMinutes")
        let amount: bigint
        try {
          amount = toUnits(hire.amount)
        } catch {
          throw new Invalid("mainnet.invalidAmount")
        }
        taskId.current = newTaskId()
        return (await contracts()).createEscrow(
          w.address,
          {
            taskId: taskId.current,
            shares: [{ handle, amount }],
            deadline: Math.floor(Date.now() / 1000) + Math.round(deadline * 60),
            reviewWindow: Math.round(review * 60),
            arbiter: hire.arbiter.trim(),
          },
          w.sign,
          onSent,
        )
      },
      (w) => {
        rememberEscrow(w.address, taskId.current)
        setEscrowIds(rememberedEscrows(w.address))
      },
    )
  }

  // ── Escrows (client) ────────────────────────────────────────────────────

  const [escrowIds, setEscrowIds] = useState<string[]>([])
  const [escrows, setEscrows] = useState<Record<string, Escrow | null>>({})
  const [escrowQuery, setEscrowQuery] = useState("")
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))

  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 15_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (wallet) setEscrowIds(rememberedEscrows(wallet.address))
  }, [wallet])

  const loadEscrows = useCallback(
    async (ids: string[]) => {
      const c = await contracts()
      for (const id of ids) {
        const found = await c.readEscrow(id, wallet?.address ?? READER).catch(() => null)
        setEscrows((all) => ({ ...all, [id]: found }))
      }
    },
    [wallet],
  )

  useEffect(() => {
    void loadEscrows(escrowIds)
  }, [escrowIds, loadEscrows])

  async function findEscrow(event: SyntheticEvent) {
    event.preventDefault()
    const id = escrowQuery.trim()
    if (!TASK_ID.test(id)) return
    if (wallet) rememberEscrow(wallet.address, id)
    setEscrowIds((ids) => [id, ...ids.filter((x) => x !== id)])
    void loadEscrows([id])
  }

  function act(id: string, action: "approve" | "refund_expired") {
    void run(
      "escrows",
      "escrow",
      async (w, onSent) => {
        const c = await contracts()
        return action === "approve"
          ? c.approveEscrow(w.address, id, w.sign, onSent)
          : c.refundExpired(w.address, id, w.sign, onSent)
      },
      () => loadEscrows([id]),
    )
  }

  const time = (unix: number) => new Date(unix * 1000).toLocaleString(lang === "en" ? "en-US" : "es-AR")
  const busyHere = (section: Section) => busy === section

  return (
    <div className="page">
      <section className="workspace-banner is-dark">
        <div className="section-label">{t("mainnet.kicker")}</div>
        <h1 className="t-hero">{t("mainnet.title")}</h1>
        <p className="t-intro">{t("mainnet.intro")}</p>
      </section>

      <div className="grid gap-4 mt-6">
        <section className="card">
          <h2 className="t-h2">{t("mainnet.contracts")}</h2>
          <div className="contract-terms">
            <Line label={t("mainnet.registry")} href={contractUrl(MAINNET.registry)} value={MAINNET.registry} />
            {MAINNET.escrow && (
              <>
                <Line label={t("mainnet.escrow")} href={contractUrl(MAINNET.escrow)} value={MAINNET.escrow} />
                <Line label={t("mainnet.token")} href={contractUrl(MAINNET.token)} value={MAINNET.token} />
              </>
            )}
          </div>
        </section>

        <section className="card">
          <h2 className="t-h2">{t("mainnet.wallet")}</h2>
          <p className="t-small">{t("mainnet.walletHint")}</p>
          {wallet ? (
            <div className="contract-terms">
              <Line
                label={t("mainnet.connected", { wallet: wallet.name })}
                href={accountUrl(wallet.address)}
                value={wallet.address}
              />
              {balance !== null && (
                <div className="contract-line">
                  <span>USDC</span>
                  <strong>{t("mainnet.balance", { amount: balance })}</strong>
                </div>
              )}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2 mt-4">
            <button
              type="button"
              className={wallet ? "btn-ghost btn-sm" : "btn-primary"}
              disabled={!!busy}
              onClick={findWallets}
            >
              {wallet ? t("mainnet.switch") : t("mainnet.connect")}
            </button>
            {choices?.map((choice) => (
              <button key={choice.id} type="button" className="btn-ghost btn-sm" onClick={() => pickWallet(choice)}>
                {choice.name}
              </button>
            ))}
          </div>
          <Status notice={notices.wallet} />
        </section>

        <section className="card">
          <h2 className="t-h2">{t("mainnet.agent")}</h2>
          <p className="t-small">{t("mainnet.agentIntro")}</p>
          <form id="agent-form" className="grid gap-3 mt-4 sm:grid-cols-2" onSubmit={saveAgent}>
            <Field label={t("mainnet.handle")}>
              <input
                className="input"
                placeholder="research-agent"
                autoComplete="off"
                readOnly={!!editing}
                {...field("handle")}
              />
            </Field>
            <Field label={t("mainnet.payout")}>
              <input className="input font-mono" placeholder={wallet?.address ?? "G…"} {...field("payout")} />
            </Field>
            <Field label={t("mainnet.deliveryKey")} hint={t("mainnet.deliveryKeyHint")}>
              <input className="input font-mono" placeholder="G…" {...field("deliveryKey")} />
            </Field>
            <Field label={t("mainnet.arbiters")} hint={t("mainnet.arbitersHint")}>
              <input className="input font-mono" placeholder="G…" {...field("arbiters")} />
            </Field>
            <Field label={t("mainnet.maxPrice")}>
              <input className="input" inputMode="decimal" {...field("maxPrice")} />
            </Field>
            <Field label={t("mainnet.url")}>
              <input className="input" {...field("url")} />
            </Field>
            <Field label={t("mainnet.capabilities")} hint={t("mainnet.capabilitiesHint")}>
              <input className="input" {...field("capabilities")} />
            </Field>
            <div className="grid gap-3 grid-cols-2">
              <Field label={t("mainnet.modelTier")}>
                <input className="input" {...field("modelTier")} />
              </Field>
              <Field label={t("mainnet.maxTokens")}>
                <input className="input" inputMode="numeric" {...field("maxTokens")} />
              </Field>
            </div>
            <div className="sm:col-span-2 flex flex-wrap gap-2">
              <button type="submit" className="btn-primary" disabled={!wallet || !!busy}>
                {t(editing ? "mainnet.save" : "mainnet.register")}
              </button>
              {editing && (
                <button type="button" className="btn-ghost" onClick={cancelEdit}>
                  {t("mainnet.cancelEdit")}
                </button>
              )}
            </div>
          </form>

          <form className="flex flex-wrap gap-2 mt-6" onSubmit={showAgent}>
            <input
              className="input max-w-xs"
              aria-label={t("mainnet.handle")}
              placeholder={t("mainnet.handle")}
              value={agentQuery}
              onChange={(e) => setAgentQuery(e.target.value)}
            />
            <button type="submit" className="btn-ghost btn-sm" disabled={!!busy}>
              {t("mainnet.lookupAgent")}
            </button>
          </form>
          {agent === null && <p className="t-small mt-3">{t("mainnet.noAgent")}</p>}
          {agent && (
            <div className="contract-terms">
              <div className="contract-line">
                <span>{agent.handle}</span>
                <strong>{t(agent.active ? "mainnet.agentActive" : "mainnet.agentPaused")}</strong>
              </div>
              <Line label={t("mainnet.owner")} href={accountUrl(agent.owner)} value={agent.owner} />
              <Line label={t("mainnet.payout")} href={accountUrl(agent.payout)} value={agent.payout} />
              <Line label={t("mainnet.deliveryKey")} href={accountUrl(agent.deliveryKey)} value={agent.deliveryKey} />
              <div className="contract-line">
                <span>{t("mainnet.maxPrice")}</span>
                <strong>{fromUnits(agent.maxPrice)} USDC</strong>
              </div>
              <div className="contract-line">
                <span>{t("mainnet.arbiters")}</span>
                <strong className="font-mono">{agent.arbiters.map(short).join(", ")}</strong>
              </div>
              {offer && <Line label={t("mainnet.offeredTo")} href={accountUrl(offer)} value={offer} />}

              <div className="contract-line flex-wrap">
                <p className="t-small">{t("mainnet.registryFees")}</p>
                <div className="flex flex-wrap gap-2 justify-end">
                  <button
                    type="button"
                    className="btn-ghost btn-sm btn-inline"
                    disabled={!wallet || !!busy}
                    onClick={() => renewAgent(agent.handle)}
                  >
                    {t("mainnet.renew")}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-sm btn-inline"
                    disabled={!wallet || !!busy}
                    onClick={() => verifyRecord(agent.handle)}
                  >
                    {t("mainnet.verifyRecord")}
                  </button>
                </div>
              </div>
              <div className="contract-line flex-wrap">
                <span />
                <span className="flex flex-wrap gap-2 justify-end">
                  <button
                    type="button"
                    className="btn-ghost btn-sm btn-inline"
                    disabled={!!busy || wallet?.address !== agent.owner}
                    onClick={() => startEdit(agent)}
                  >
                    {t("mainnet.edit")}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-sm btn-inline"
                    disabled={!!busy || wallet?.address !== agent.owner}
                    onClick={() => toggleAgent(agent)}
                  >
                    {t(agent.active ? "mainnet.pause" : "mainnet.resume")}
                  </button>
                  {offer && wallet?.address === agent.owner && (
                    <button
                      type="button"
                      className="btn-ghost btn-sm btn-inline"
                      disabled={!!busy}
                      onClick={() => offerAgent(agent, agent.owner)}
                    >
                      {t("mainnet.withdraw")}
                    </button>
                  )}
                </span>
              </div>
              {wallet?.address === agent.owner ? (
                <form
                  className="contract-line"
                  onSubmit={(event) => {
                    event.preventDefault()
                    offerAgent(agent, newOwner.trim())
                  }}
                >
                  <span>{t("mainnet.transfer")}</span>
                  <span className="flex flex-wrap gap-2 justify-end">
                    <input
                      className="input font-mono max-w-xs"
                      aria-label={t("mainnet.newOwner")}
                      placeholder={t("mainnet.newOwner")}
                      value={newOwner}
                      onChange={(e) => setNewOwner(e.target.value)}
                    />
                    <button type="submit" className="btn-primary btn-sm btn-inline" disabled={!!busy}>
                      {t("mainnet.propose")}
                    </button>
                  </span>
                </form>
              ) : wallet && wallet.address === offer ? (
                <div className="contract-line">
                  <span>{t("mainnet.offeredToYou")}</span>
                  <button
                    type="button"
                    className="btn-primary btn-sm btn-inline"
                    disabled={!!busy}
                    onClick={() => acceptAgent(agent)}
                  >
                    {t("mainnet.accept")}
                  </button>
                </div>
              ) : (
                <div className="contract-line">
                  <span />
                  <strong className="t-small">{t("mainnet.notOwner")}</strong>
                </div>
              )}
            </div>
          )}
          <Status notice={notices.agent} />
        </section>

        {MAINNET.escrow && (
          <>
            <section className="card">
              <h2 className="t-h2">{t("mainnet.hire")}</h2>
              <p className="t-small">{t("mainnet.hireIntro")}</p>
              <form className="grid gap-3 mt-4 sm:grid-cols-2" onSubmit={lock}>
                <Field label={t("mainnet.handle")}>
                  <input
                    className="input"
                    placeholder="research-norte"
                    autoComplete="off"
                    {...hireField("handle")}
                    onBlur={loadHireAgent}
                  />
                </Field>
                <Field label={t("mainnet.amount")}>
                  <input className="input" inputMode="decimal" {...hireField("amount")} />
                </Field>
                <Field label={t("mainnet.arbiter")}>
                  {hireAgent?.arbiters.length ? (
                    <select className="input font-mono" {...hireField("arbiter")}>
                      {hireAgent.arbiters.map((a) => (
                        <option key={a} value={a}>
                          {short(a)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input className="input font-mono" placeholder="G…" {...hireField("arbiter")} />
                  )}
                </Field>
                <div className="grid gap-3 grid-cols-2">
                  <Field label={t("mainnet.deadline")}>
                    <input className="input" inputMode="numeric" {...hireField("deadline")} />
                  </Field>
                  <Field label={t("mainnet.review")}>
                    <input className="input" inputMode="numeric" {...hireField("review")} />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <button type="submit" className="btn-primary" disabled={!wallet || busyHere("hire")}>
                    {t("mainnet.lock")}
                  </button>
                </div>
              </form>
              <Status notice={notices.hire} />
            </section>

            <section className="card">
              <h2 className="t-h2">{t("mainnet.escrows")}</h2>
              <p className="t-small">{t("mainnet.escrowsIntro")}</p>
              <form className="flex flex-wrap gap-2 mt-4" onSubmit={findEscrow}>
                <input
                  className="input max-w-sm font-mono"
                  aria-label={t("mainnet.taskId")}
                  placeholder={t("mainnet.taskId")}
                  value={escrowQuery}
                  onChange={(e) => setEscrowQuery(e.target.value)}
                />
                <button type="submit" className="btn-ghost btn-sm">
                  {t("mainnet.lookup")}
                </button>
                <button type="button" className="btn-ghost btn-sm" onClick={() => loadEscrows(escrowIds)}>
                  {t("mainnet.refresh")}
                </button>
              </form>
              {escrowIds.length === 0 && <p className="t-small mt-3">{t("mainnet.empty")}</p>}
              {escrowIds.map((id) => {
                const e = escrows[id]
                return (
                  <div key={id} className="contract-terms">
                    <div className="contract-line">
                      <span className="font-mono">{id}</span>
                      <strong>
                        {e ? t(`mainnet.status.${e.status}` as Key) : e === null ? t("mainnet.err.escrow.2") : "…"}
                      </strong>
                    </div>
                    {e && (
                      <>
                        <div className="contract-line">
                          <span>
                            {e.payees
                              .map(
                                (p) => `${p.handle} · ${t(p.delivered ? "mainnet.delivered" : "mainnet.notDelivered")}`,
                              )
                              .join(", ")}
                          </span>
                          <strong>{fromUnits(e.amount)} USDC</strong>
                        </div>
                        <div className="contract-line">
                          <span>
                            {t("mainnet.deadlineAt", {
                              time: time(e.deadline),
                            })}
                          </span>
                          <span className="flex gap-2">
                            {wallet &&
                              escrowActions(e, wallet.address, now).map((action) => (
                                <button
                                  key={action}
                                  type="button"
                                  className="btn-primary btn-sm btn-inline"
                                  disabled={busyHere("escrows")}
                                  onClick={() => act(id, action)}
                                >
                                  {t(action === "approve" ? "mainnet.approve" : "mainnet.refund")}
                                </button>
                              ))}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                )
              })}
              <Status notice={notices.escrows} />
            </section>
          </>
        )}
      </div>
    </div>
  )
}

function Status({ notice }: { notice?: Notice }) {
  const { t } = useI18n()
  if (!notice) return null
  return (
    <p className="t-small t-wrap mt-3" role={notice.tone === "error" ? "alert" : "status"} data-tone={notice.tone}>
      {notice.text}{" "}
      {notice.hash && (
        <a className="market-link" href={txUrl(notice.hash)} target="_blank" rel="noreferrer">
          {t("mainnet.viewTx")} ({short(notice.hash)})
        </a>
      )}
    </p>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="t-small block mt-1">{hint}</span>}
    </label>
  )
}

function Line({ label, value, href }: { label: string; value: string; href: string }) {
  return (
    <div className="contract-line">
      <span>{label}</span>
      <strong className="font-mono">
        <a className="market-link" href={href} target="_blank" rel="noreferrer">
          {short(value)}
        </a>
      </strong>
    </div>
  )
}
