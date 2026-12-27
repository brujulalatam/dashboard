/** Wallet sign-in is independent of the optional profile. */
import { localDemo, connectDemoWallet } from "@/lib/local-demo"
import { useCallback, useEffect, useState } from "react"
import { Link } from "@/components/link"
import { useRouter, useSearchParams } from "@/lib/navigation"
import { connectWallet } from "@/lib/wallet"
import { getWalletAuthHeader } from "@/lib/wallet-auth"
import { getSessionAddress } from "@/lib/account"
import { safeReturnTo } from "@/lib/return-to"
import { useI18n } from "@/lib/i18n"
import { AuthFrame } from "@/components/auth-frame"
import { Divider, SocialSignIn } from "@/components/social-sign-in"
import { ErrorState, Loading } from "@/components/ui/states"

type View = "checking" | "ready"

export default function LoginPage() {
  const { t } = useI18n()
  const router = useRouter()
  const params = useSearchParams()

  const [view, setView] = useState<View>("checking")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** Where they were going before the wall stopped them. Validated. */
  const destination = safeReturnTo(params.get("returnTo"))
  const expired = params.get("reason") === "expired"

  /** Someone who is already in should not be asked to sign in again. */
  useEffect(() => {
    let cancelled = false
    getSessionAddress().then((address) => {
      if (cancelled) return
      if (address) router.replace(destination)
      else setView("ready")
    }).catch(() => { if (!cancelled) setView("ready") })
    return () => {
      cancelled = true
    }
  }, [router, destination])

  const signIn = useCallback(async (demo = false) => {
    setBusy(true)
    setError(null)
    try {
      if (demo) await connectDemoWallet()
      else await connectWallet()
      await getWalletAuthHeader(true)
      router.replace(destination)
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      const rejected = /reject|declin|denied|cancel/i.test(message)
      setError(message.includes("Stellar Testnet") ? t("auth.testnetOnly") : rejected ? t("auth.signRejected") : `${t("auth.connectFailed")} ${message}`)
    } finally {
      setBusy(false)
    }
  }, [router, destination, t])

  const afterSocial = useCallback(async () => router.replace(destination), [router, destination])

  return (
    <AuthFrame>
      {view === "checking" && <Loading title={t("login.checking")} />}

      {view === "ready" && (
        <>
          <h1 className="t-h2">{t("login.title")}</h1>
          <p className="t-small" style={{ margin: "0 0 22px" }}>{t(localDemo ? "auth.localHint" : "login.subtitle")}</p>

          {expired && (
            <p
              className="t-small"
              style={{ color: "var(--text)", margin: "0 0 18px", borderLeft: "2px solid var(--text)", paddingLeft: 10 }}
            >
              {t("login.expired")}
            </p>
          )}

          {localDemo ? (
            <button className="btn-primary" type="button" disabled={busy} onClick={() => signIn(true)} style={{ width: "100%" }}>
              {t("auth.localWallet")}
            </button>
          ) : <SocialSignIn onDone={afterSocial} />}
          <Divider>{t("social.walletDivider")}</Divider>

          <button
            className="btn-ghost"
            onClick={() => signIn()}
            disabled={busy}
            style={{ width: "100%" }}
          >
            {busy ? (
              <>
                <span className="spinner" aria-hidden="true" />
                {t("auth.connecting")}
              </>
            ) : (
              t("login.button")
            )}
          </button>

          <p className="t-small" style={{ marginTop: 26, textAlign: "center" }}>
            {t("login.firstTime")}{" "}
            <Link href="/register" style={{ color: "var(--text)", textDecoration: "underline", textUnderlineOffset: 3 }}>
              {t("login.goRegister")}
            </Link>
          </p>
        </>
      )}

      {error && (
        <div style={{ marginTop: 18 }}>
          <ErrorState title={error} />
        </div>
      )}
    </AuthFrame>
  )
}
