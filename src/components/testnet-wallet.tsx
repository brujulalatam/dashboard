import { useEffect, useState } from "react"
import { useI18n, type Key } from "@/lib/i18n"
import { account, changeAccount, wallet } from "@/lib/testnet-payments"
export function TestnetWallet() {
  const { t } = useI18n()
  const [address, set] = useState<string | null>(null)
  const [error, fail] = useState<Key>()
  const [busy, wait] = useState(false)
  useEffect(() => {
    const sync = () => {
      set(account())
      fail(undefined)
    }
    sync()
    window.addEventListener("lab:wallet", sync)
    return () => window.removeEventListener("lab:wallet", sync)
  }, [])
  async function connect() {
    wait(true)
    try {
      changeAccount(address ? undefined : await wallet(true))
    } catch (e) {
      const code = (e as Error).message
      fail(code === "network" ? "auth.testnetOnly" : code === "missing" ? "lab.missing" : "lab.account")
    } finally {
      wait(false)
    }
  }
  return (
    <div>
      <button className="btn-ghost btn-sm" disabled={busy} onClick={connect}>
        {address
          ? address.slice(0, 5) + "…" + address.slice(-4) + " · " + t("lab.disconnect")
          : t("lab.connect")}
      </button>
      {error && (
        <div className="t-small" role="alert">
          {t(error)}{" "}
          {error === "lab.missing" && (
            <a href="https://www.freighter.app/" target="_blank" rel="noreferrer">
              Freighter ↗
            </a>
          )}
        </div>
      )}
    </div>
  )
}
