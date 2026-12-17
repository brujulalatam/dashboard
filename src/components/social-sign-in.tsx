/**
 * Sign in with an account you already have: Google, GitHub, X, Discord or
 * an e-mailed code, through CosmosPay (lib/cosmos-auth.ts).
 *
 * The buttons come from the providers the app enabled in CosmosPay's
 * dashboard, so turning one on or off there needs no deploy here. When it
 * succeeds, the person has an in-browser Stellar wallet and a Brújula
 * session — the same session a Freighter signature gives — and `onDone`
 * decides where they go next.
 *
 * Square, mono, one column: the brand's buttons.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { useI18n } from "@/lib/i18n"
import {
  CosmosError,
  describeCosmosError,
  finishWithWallet,
  fundOnTestnet,
  getProviders,
  isCosmosConfigured,
  openSignInPopup,
  signInWithSource,
  startEmail,
  verifyEmailCode,
  type ClaimAnswer,
  type Providers,
  type SignedIn,
} from "@/lib/cosmos-auth"
import { activateLocalWallet } from "@/lib/local-wallet"
import { getWalletAuthHeader } from "@/lib/wallet-auth"

/** Kept for the registration form, so it can be filled in for them. */
export const SOCIAL_IDENTITY_KEY = "brujula_social_identity_v1"

type Phase =
  | { kind: "idle" }
  | { kind: "popup"; source: string }
  | { kind: "code"; email: string; claimToken: string }
  | { kind: "wallet" }

/** Shown while the providers load, and in development before configuration. */
const FALLBACK: Providers = {
  sources: [
    { id: "google", name: "Google" },
    { id: "github", name: "GitHub" },
  ],
  email: true,
  chains: ["stellar"],
}

export function SocialSignIn({ onDone }: { onDone: (result: SignedIn) => void | Promise<void> }) {
  const { t, lang } = useI18n()
  const configured = isCosmosConfigured()
  const [providers, setProviders] = useState<Providers | null>(configured ? null : FALLBACK)
  const [unavailable, setUnavailable] = useState(false)
  const [phase, setPhase] = useState<Phase>({ kind: "idle" })
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!configured) return
    let cancelled = false
    getProviders()
      .then((p) => !cancelled && setProviders(p))
      .catch(() => {
        if (cancelled) return
        setUnavailable(true)
        setProviders({ sources: [], email: false, chains: [] })
      })
    return () => {
      cancelled = true
      abort.current?.abort()
    }
  }, [configured])

  const fail = useCallback(
    (err: unknown) => {
      setError(describeCosmosError(err, lang))
      setPhase({ kind: "idle" })
    },
    [lang],
  )

  /** From a claim's answer to a signed-in person, whatever path got here. */
  const settle = useCallback(
    async (answer: ClaimAnswer, emailForCode?: string) => {
      if (answer.status === "verify_email") {
        setCode("")
        setPhase({ kind: "code", email: answer.email || emailForCode || "", claimToken: answer.claimToken })
        return
      }
      if (answer.status === "invalid") {
        setError(t("social.codeInvalid", { n: String(answer.attemptsLeft) }))
        return
      }
      if (answer.status === "locked") {
        setError(t("social.codeLocked"))
        setPhase({ kind: "idle" })
        return
      }
      if (answer.status === "expired") {
        setError(t("social.codeExpired"))
        setPhase({ kind: "idle" })
        return
      }
      if (answer.status !== "ready") throw new CosmosError(answer.status)

      setPhase({ kind: "wallet" })
      const result = await finishWithWallet(answer)
      activateLocalWallet(result.address)
      if (result.account === "new") await fundOnTestnet(result.address)
      // Brújula's own session: the in-browser wallet signs the marketplace's
      // challenge, exactly as Freighter would. CosmosPay is done by now, so a
      // failure here is ours, and it is named as ours.
      try {
        await getWalletAuthHeader()
      } catch (err) {
        console.error("Brújula session after social sign-in:", err)
        throw new CosmosError("session_failed")
      }
      try {
        sessionStorage.setItem(SOCIAL_IDENTITY_KEY, JSON.stringify(result.identity))
      } catch {
        // Storage refused; the form simply starts empty.
      }
      await onDone(result)
    },
    [onDone, t],
  )

  function withSource(source: string) {
    setError(null)
    // Opened here, synchronously, or the browser treats it as a pop-up ad.
    const popup = openSignInPopup()
    if (!popup) {
      setError(describeCosmosError(new CosmosError("popup_blocked"), lang))
      return
    }
    setPhase({ kind: "popup", source })
    abort.current?.abort()
    abort.current = new AbortController()
    signInWithSource(source, popup, abort.current.signal)
      .then((answer) => settle(answer))
      .catch((err) => {
        try {
          popup.close()
        } catch {
          // Already gone.
        }
        fail(err)
      })
  }

  async function sendCode(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    const value = email.trim()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) {
      setError(t("auth.emailInvalid"))
      return
    }
    try {
      setPhase({ kind: "popup", source: "email" })
      const { claimToken } = await startEmail(value)
      setCode("")
      setPhase({ kind: "code", email: value, claimToken })
    } catch (err) {
      fail(err)
    }
  }

  async function checkCode(event: React.FormEvent) {
    event.preventDefault()
    if (phase.kind !== "code") return
    setError(null)
    const current = phase
    try {
      const answer = await verifyEmailCode(current.claimToken, code)
      await settle(answer, current.email)
    } catch (err) {
      fail(err)
    }
  }

  const busy = phase.kind === "popup" || phase.kind === "wallet"
  const disabled = !configured || busy

  if (phase.kind === "code") {
    return (
      <form onSubmit={checkCode} style={{ display: "grid", gap: 10 }}>
        <p className="t-small" style={{ margin: 0 }}>
          {t("social.codeSent", { email: phase.email })}
        </p>
        <label className="field-label" htmlFor="social-code" style={{ margin: "6px 0 0" }}>
          {t("social.codeLabel")}
        </label>
        <input
          id="social-code"
          className="input"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          style={{ fontFamily: "var(--mono)", fontSize: 20, letterSpacing: "0.4em" }}
          autoFocus
        />
        <button className="btn-primary" type="submit" disabled={code.length !== 6}>
          {t("social.codeSubmit")}
        </button>
        <button
          type="button"
          className="back-action"
          onClick={() => {
            setError(null)
            setPhase({ kind: "idle" })
          }}
          style={{ margin: "4px 0 0", justifySelf: "start" }}
        >
          ← {t("social.codeChange")}
        </button>
        {error && <Note>{error}</Note>}
      </form>
    )
  }

  return (
    <div style={{ display: "grid", gap: 0 }}>
      {!configured && <Note dashed>{t("social.notConfigured")}</Note>}
      {unavailable && <Note dashed>{t("social.unavailable")}</Note>}

      {providers === null && (
        <p className="t-small" style={{ margin: "0 0 10px", display: "flex", alignItems: "center", gap: 8 }}>
          <span className="spinner" aria-hidden="true" /> {t("social.loading")}
        </p>
      )}

      {providers && providers.sources.length > 0 && (
        <div style={{ display: "grid", border: "1px solid var(--border2)" }}>
          {providers.sources.map((s, i) => {
            const waiting = phase.kind === "popup" && phase.source === s.id
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => withSource(s.id)}
                disabled={disabled}
                className="social-btn"
                style={{ borderTop: i ? "1px solid var(--border)" : 0 }}
              >
                <ProviderMark id={s.id} />
                <span style={{ flex: 1, textAlign: "left" }}>
                  {waiting ? t("social.waiting") : t("social.continueWith", { name: s.name })}
                </span>
                {waiting ? <span className="spinner" aria-hidden="true" /> : <span aria-hidden="true">→</span>}
              </button>
            )
          })}
        </div>
      )}

      {providers?.email && (
        <>
          <Divider>{t("social.emailDivider")}</Divider>
          <form onSubmit={sendCode} style={{ display: "flex", gap: 0 }}>
            <label htmlFor="social-email" className="sr-only">
              {t("social.emailLabel")}
            </label>
            <input
              id="social-email"
              className="input"
              type="email"
              autoComplete="email"
              placeholder={t("auth.emailPlaceholder")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={disabled}
              style={{ borderRight: 0, minHeight: 44 }}
            />
            <button className="btn-primary" type="submit" disabled={disabled} style={{ width: "auto", flexShrink: 0 }}>
              {phase.kind === "popup" && phase.source === "email" ? (
                <span className="spinner" aria-hidden="true" />
              ) : (
                t("social.emailSend")
              )}
            </button>
          </form>
        </>
      )}

      {phase.kind === "wallet" && (
        <p className="t-small" style={{ margin: "12px 0 0", display: "flex", alignItems: "center", gap: 8 }}>
          <span className="spinner" aria-hidden="true" /> {t("social.creatingWallet")}
        </p>
      )}

      {configured && phase.kind === "idle" && !error && (
        <p className="t-small" style={{ margin: "10px 0 0", fontFamily: "var(--mono)", fontSize: 11, color: "var(--dim)" }}>
          {t("social.walletNote")}
        </p>
      )}

      {error && <Note>{error}</Note>}

      <style>{SOCIAL_CSS}</style>
    </div>
  )
}

/** A thin rule with words in the middle: "o con tu correo". */
export function Divider({ children }: { children: ReactNode }) {
  return (
    <div
      role="separator"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        margin: "18px 0",
        fontFamily: "var(--mono)",
        fontSize: 11,
        letterSpacing: "0.12em",
        textTransform: "uppercase",
        color: "var(--dim)",
      }}
    >
      <span style={{ flex: 1, height: 1, background: "var(--border)" }} />
      {children}
      <span style={{ flex: 1, height: 1, background: "var(--border)" }} />
    </div>
  )
}

function Note({ children, dashed = false }: { children: ReactNode; dashed?: boolean }) {
  return (
    <p
      role={dashed ? undefined : "alert"}
      style={{
        margin: "12px 0",
        padding: "10px 12px",
        fontSize: 12.5,
        lineHeight: 1.55,
        border: dashed ? "1px dashed var(--border2)" : "1px solid var(--text)",
        borderLeftWidth: dashed ? 1 : 4,
        color: "var(--text)",
        background: "var(--surface)",
      }}
    >
      {children}
    </p>
  )
}

/** Monochrome provider marks, 16px. */
function ProviderMark({ id }: { id: string }) {
  const common = { width: 16, height: 16, "aria-hidden": true as const, fill: "currentColor", style: { flex: "none" } }
  switch (id) {
    case "google":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <path d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z" />
        </svg>
      )
    case "github":
      return (
        <svg viewBox="0 0 1024 1024" {...common}>
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M512 0C229.12 0 0 229.12 0 512c0 226.56 146.56 417.92 350.08 485.76 25.6 4.48 35.2-10.88 35.2-24.32 0-12.16-.64-52.48-.64-95.36-128.64 23.68-161.92-31.36-172.16-60.16-5.76-14.72-30.72-60.16-52.48-72.32-17.92-9.6-43.52-33.28-.64-33.92 40.32-.64 69.12 37.12 78.72 52.48 46.08 77.44 119.68 55.68 149.12 42.24 4.48-33.28 17.92-55.68 32.64-68.48-113.92-12.8-232.96-56.96-232.96-252.8 0-55.68 19.84-101.76 52.48-137.6-5.12-12.8-23.04-65.28 5.12-135.68 0 0 42.88-13.44 140.8 52.48 40.96-11.52 84.48-17.28 128-17.28s87.04 5.76 128 17.28c97.92-66.56 140.8-52.48 140.8-52.48 28.16 70.4 10.24 122.88 5.12 135.68 32.64 35.84 52.48 81.28 52.48 137.6 0 196.48-119.68 240-233.6 252.8 18.56 16 34.56 46.72 34.56 94.72 0 68.48-.64 123.52-.64 140.8 0 13.44 9.6 29.44 35.2 24.32C877.44 929.92 1024 737.92 1024 512 1024 229.12 794.88 0 512 0"
          />
        </svg>
      )
    case "x":
    case "twitter":
      return (
        <svg viewBox="0 0 1200 1227" {...common}>
          <path d="M714.163 519.284 1160.89 0h-105.86L667.137 450.887 357.328 0H0l468.492 681.821L0 1226.37h105.866l409.625-476.152 327.181 476.152H1200L714.137 519.284h.026ZM569.165 687.828l-47.468-67.894-377.686-540.24h162.604l304.797 435.991 47.468 67.894 396.2 566.721H892.476L569.165 687.854v-.026Z" />
        </svg>
      )
    case "discord":
      return (
        <svg viewBox="0 0 256 199" {...common}>
          <path d="M216.856 16.597A208.502 208.502 0 0 0 164.042 0c-2.275 4.113-4.933 9.645-6.766 14.046-19.692-2.961-39.203-2.961-58.533 0-1.832-4.4-4.55-9.933-6.846-14.046a207.809 207.809 0 0 0-52.855 16.638C5.618 67.147-3.443 116.4 1.087 164.956c22.169 16.555 43.653 26.612 64.775 33.193A161.094 161.094 0 0 0 79.735 175.3a136.413 136.413 0 0 1-21.846-10.632 108.636 108.636 0 0 0 5.356-4.237c42.122 19.702 87.89 19.702 129.51 0a131.66 131.66 0 0 0 5.355 4.237 136.07 136.07 0 0 1-21.886 10.653c4.006 8.02 8.638 15.67 13.873 22.848 21.142-6.58 42.646-16.637 64.815-33.213 5.316-56.288-9.08-105.09-38.056-148.36ZM85.474 135.095c-12.645 0-23.015-11.805-23.015-26.18s10.149-26.2 23.015-26.2c12.867 0 23.236 11.804 23.015 26.2.02 14.375-10.148 26.18-23.015 26.18Zm85.051 0c-12.645 0-23.014-11.805-23.014-26.18s10.148-26.2 23.014-26.2c12.867 0 23.236 11.804 23.015 26.2 0 14.375-10.148 26.18-23.015 26.18Z" />
        </svg>
      )
    default:
      return (
        <span
          aria-hidden="true"
          style={{ width: 16, height: 16, display: "inline-grid", placeItems: "center", fontFamily: "var(--mono)", fontSize: 11, border: "1px solid currentColor" }}
        >
          {id.charAt(0).toUpperCase()}
        </span>
      )
  }
}

const SOCIAL_CSS = `
.social-btn{display:flex;align-items:center;gap:12px;width:100%;min-height:48px;padding:0 16px;background:var(--surface);color:var(--text);border:0;font-family:var(--mono);font-size:13px;cursor:pointer;transition:background-color .15s}
.social-btn:hover:not(:disabled){background:var(--surface2)}
.social-btn:disabled{cursor:not-allowed;color:var(--dim)}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
`
