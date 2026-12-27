/**
 * The application frame: sidebar, topbar, content.
 *
 * A fixed 248px rail with the account block pinned to its bottom, and a
 * topbar with breadcrumb and avatar.
 *
 * Sections that do not exist yet are shown and disabled, marked "Pronto",
 * exactly as the prototype does. It is more honest than hiding them and it
 * says where the product is going.
 */

import { Link } from "@/components/link"
import { usePathname, useRouter } from "@/lib/navigation"
import { useEffect, useState, type ReactNode } from "react"
import { BrujulaMark } from "@/components/logo/BrujulaMark"
import { OrbitIcon } from "@/components/orbit-icon"
import { BrujulaWordmark } from "@/components/logo/BrujulaWordmark"
import type { IconName } from "@/components/px"
import { LangSwitch } from "@/components/lang-switch"
import { ThemeSwitch } from "@/components/theme-switch"
import { EscrowBar } from "@/components/escrow-bar"
import { TestnetWallet } from "@/components/testnet-wallet"
import { localDemo, testnetPreview } from "@/lib/local-demo"
import { getProfile, signOut } from "@/lib/account"
import { prepareWallet } from "@/lib/marketplace"
import { trustlessWork } from "@/lib/payments/provider"
import { isFresh, onBalanceChange, readCachedBalance, writeCachedBalance } from "@/lib/balance-cache"
import { useAdminPending } from "@/lib/use-admin-access"
import { useI18n, type Key } from "@/lib/i18n"
import { EXPLORER_URL, NETWORK_LABEL, landingUrl } from "@/lib/env"

type Section = { href: string; key: Key; icon: IconName; /** A number to act on, next to the name. */ count?: number }

/** Built sections. Each one is a real screen. */
const SECTIONS: Section[] = [
  { href: "/agents", key: "nav.agents", icon: "user" },
  { href: "/pm", key: "nav.pm", icon: "list" },
  { href: "/dashboard", key: "activity.nav", icon: "bars" },
  { href: "/escrows", key: "nav.escrows", icon: "lock" },
  { href: "/verify", key: "nav.verify", icon: "shield" },
  { href: "/hire", key: "nav.hire", icon: "spark" },
  { href: "/mainnet", key: "nav.mainnet", icon: "globe" },
  { href: "/code-review", key: "nav.codeReview", icon: "eye" },
]

/** Only in an admin's menu. */
const ACCESS: Section = { href: "/code-review/access", key: "cr.access.title", icon: "user" }
const DISPUTES: Section = { href: "/disputes", key: "disputes.title", icon: "scale" }

/** The section a path belongs to: the screen itself or anything under it. */
export function isSectionActive(href: string, pathname: string): boolean {
  // A section of its own, though its address is under code review.
  if (href === "/code-review" && isSectionActive(ACCESS.href, pathname)) return false
  return pathname === href || pathname.startsWith(`${href}/`)
}

/** Named in the menu, not built. Shown so the shape is legible. */
const COMING: { key: Key; icon: IconName }[] = [
  { key: "nav.myAgents", icon: "code" },
  { key: "nav.wallet", icon: "coin" },
  { key: "nav.help", icon: "chat" },
]

const EXPLORER = EXPLORER_URL

const baseSections = testnetPreview ? SECTIONS.filter(s => ["/dashboard","/verify","/agents","/escrows"].includes(s.href)) : SECTIONS
const NETWORK = localDemo ? "Local" : NETWORK_LABEL

/** "5.5000000" is 5.5 and "100" stays 100. */
const withoutZeros = (amount: string) => (amount.includes(".") ? amount.replace(/\.?0+$/, "") : amount);

/**
 * `address` is null for a visitor with no session. Only the public screens
 * render the shell that way (the catalogue and code review); every other
 * screen is behind the login and always passes one.
 */
export function AppShell({ address, children }: { address: string | null; children: ReactNode }) {
  const { t } = useI18n()
  const pathname = usePathname()
  // The registry has its own wallet and always uses the public Stellar network.
  const mainnet = isSectionActive("/mainnet", pathname)
  // Entered with GitHub and free of charge: nothing here asks a visitor for a wallet.
  const noWallet = mainnet || ["/pm", "/code-review", DISPUTES.href].some((href) => isSectionActive(href, pathname))
  const router = useRouter()
  const pending = useAdminPending()
  const sections = pending === null || testnetPreview ? baseSections : [
    ...baseSections,
    ...(trustlessWork ? [DISPUTES] : []),
    { ...ACCESS, count: pending },
  ]
  const [name, setName] = useState("")
  // null = not asked yet, "" = the lookup failed, else the figure.
  const [balance, setBalance] = useState<string | null>(null)
  /** Counts the payments made on this screen, to read the balance again after each. */
  const [moved, setMoved] = useState(0)
  useEffect(() => onBalanceChange(() => setMoved((n) => n + 1)), [])
  const [copied, setCopied] = useState(false)

  // The profile is for the avatar and the greeting only, so a failure here
  // must not take the application down with it: the session is already
  // established and every screen works without a display name.
  //
  // A visitor has no profile to ask for, and asking would only collect a 401.
  useEffect(() => {
    if (mainnet || !address || pathname === "/verify" || pathname === "/dashboard") return
    let cancelled = false
    getProfile()
      .then((p) => !cancelled && setName(p.display_name))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [address, pathname, mainnet])

  // The balance used to live in the header's dropdown, which no longer
  // exists. It is read once per mount rather than per dropdown-open, because
  // here it is always on screen.
  useEffect(() => {
    if (mainnet || !address || pathname === "/verify" || pathname === "/dashboard") return
    let cancelled = false
    if (localDemo) {
      const refresh = () => import("@/lib/escrow-client")
        .then(({ ledger }) => ledger())
        .then(({ balance }) => { if (!cancelled) setBalance(withoutZeros(balance)) })
        .catch(() => { if (!cancelled) setBalance("") })
      void refresh()
      window.addEventListener("escrow:changed", refresh)
      return () => {
        cancelled = true
        window.removeEventListener("escrow:changed", refresh)
      }
    }
    // The last balance shows at once; the API is asked again only when it is
    // old, since it allows a few calls an hour (`@/lib/balance-cache`).
    const cached = readCachedBalance(address)
    if (cached) setBalance(cached.value)
    if (isFresh(cached)) return
    const ask = trustlessWork
      ? import("@/lib/payments/usdc").then(({ readUsdcBalance }) => readUsdcBalance(address))
      : prepareWallet(address).then((r) => withoutZeros(r.usdc_balance))
    ask
      .then((value) => {
        writeCachedBalance(address, value)
        if (!cancelled) setBalance(value)
      })
      .catch(() => !cancelled && setBalance(cached?.value ?? ""))
    return () => {
      cancelled = true
    }
  }, [address, pathname, mainnet, moved])

  async function copyAddress() {
    if (!address) return
    try {
      await navigator.clipboard.writeText(address)
    } catch {
      // Some browsers refuse outside a user gesture. The feedback still
      // flashes so the click does not feel dead; the address is selectable.
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  const current = [...SECTIONS, DISPUTES, ACCESS].find((s) => isSectionActive(s.href, pathname))
  const short = address ? `${address.slice(0, 4)}…${address.slice(-4)}` : ""
  const initial = (name || address || "?").trim().charAt(0).toUpperCase()

  async function leave() {
    await signOut()
    // The landing, and it stays there now: it no longer reads localStorage
    // to decide you are signed in, and sign-out no longer leaves that key
    // behind. Between the two, the loop has nothing left to feed on. It
    // lives on its own host since the split.
    router.push(localDemo ? "/login" : landingUrl("/"))
  }

  return (
    <div className="app-shell">
      <aside className="app-sidebar is-dark">
        <Link href={testnetPreview?"/dashboard":"/agents"} style={{ textDecoration: "none", color: "var(--text)", padding: "0 10px" }}>
          <BrujulaWordmark height={34} />
        </Link>

        <div>
          <div className="side-label">{t("nav.platform")}</div>
          <nav className="side-nav" aria-label={t("nav.label")}>
            {sections.map((s) => (
              <Link key={s.href} href={s.href} aria-current={isSectionActive(s.href, pathname) ? "page" : undefined}>
                <span className="side-ico" aria-hidden="true"><OrbitIcon name={s.icon} /></span>
                {t(s.key)}
                <PendingCount count={s.count} />
              </Link>
            ))}
          </nav>
        </div>

        <div>
          <div className="side-label">{t("nav.account")}</div>
          <nav className="side-nav">
            {COMING.map(({ key, icon }) => (
              <button key={key} disabled>
                <span className="side-ico" aria-hidden="true"><OrbitIcon name={icon} /></span>
                {t(key)}
                <span className="badge-soon">{t("auth.soon")}</span>
              </button>
            ))}
          </nav>
        </div>

        {mainnet && (
          <div className="side-foot">
            <div className="side-wallet">
              <small>{t("nav.networkLabel", { network: "Mainnet" })}</small>
              <p className="t-small">{t("mainnet.walletHint")}</p>
            </div>
          </div>
        )}
        {!noWallet && !address && !testnetPreview && (
          <div className="side-foot">
            <GuestBox pathname={pathname} />
          </div>
        )}

        {!mainnet && address && (
        <div className="side-foot">
          <div className="side-wallet">
            <small>{t("nav.networkLabel", { network: NETWORK })}</small>

            {pathname !== "/verify" && pathname !== "/dashboard" && <>
            <div className="side-wallet-row">
              <span style={{ color: "var(--muted)" }}>{t("header.balance")}</span>
              <span style={{ color: "var(--text)", fontSize: 9 }} aria-hidden="true">■</span>
            </div>
            <div style={{ marginTop: 4, marginBottom: 10 }}>
              {balance === null && (
                <span className="t-small" style={{ color: "var(--dim)" }}>{t("header.balanceLoading")}</span>
              )}
              {balance === "" && (
                <span className="t-small" style={{ color: "var(--dim)" }}>{t("header.balanceUnavailable")}</span>
              )}
              {balance && (
                <span style={{ display: "flex", alignItems: "baseline", gap: 5 }}>
                  <strong style={{ fontFamily: "var(--mono)", fontSize: 17 }}>{balance}</strong>
                  <span className="t-small" style={{ color: "var(--muted)" }}>USDC</span>
                </span>
              )}
            </div>

            </>}
            <button
              type="button"
              onClick={copyAddress}
              aria-label={t("header.copyAddress")}
              title={t("header.copyAddress")}
              style={{
                display: "flex", alignItems: "center", gap: 7, width: "100%",
                background: "transparent", border: 0, padding: 0,
                cursor: "pointer", textAlign: "left",
                color: copied ? "var(--text)" : "var(--muted)",
              }}
            >
              <span className="mono-id" style={{ fontSize: 11 }}>{short}</span>
              <span style={{ marginLeft: "auto", fontSize: 10, flexShrink: 0 }}>
                {copied ? t("common.copied") : t("common.copy")}
              </span>
            </button>

            {!localDemo && <a
              href={`${EXPLORER}/account/${address}`}
              target="_blank"
              rel="noreferrer noopener"
              className="t-small"
              style={{ display: "block", marginTop: 9, color: "var(--text)", fontFamily: "var(--mono)", fontSize: 11, textDecoration: "underline", textUnderlineOffset: 3 }}
            >
              {t("header.explorer")} ↗
            </a>}
          </div>
          <button className="btn-ghost btn-sm" onClick={leave}>
            ← {t("auth.signOut")}
          </button>
        </div>
        )}
      </aside>

      <main className="app-main">
        <header className={address ? "app-topbar" : "app-topbar is-guest"}>
          <Link className="mobile-brand" href={landingUrl("/")} aria-label={t("common.home")}><BrujulaMark size={30} /></Link>
          <div className="breadcrumb">
            {t("nav.platform")}
            <span className="sep">/</span>
            {current ? t(current.key) : t("nav.agents")}
          </div>
          <div className="top-actions">
            <ThemeSwitch />
            <LangSwitch />
            <span className="status-pill"><i aria-hidden="true" /> {mainnet ? "Mainnet" : NETWORK}</span>
            {mainnet ? null : testnetPreview ? <TestnetWallet /> : address ? (
              <span className="avatar" title={name || short}>{initial}</span>
            ) : noWallet ? null : (
              <Link
                href={`/login?returnTo=${encodeURIComponent(pathname)}`}
                className="btn-primary btn-sm"
                style={{ textDecoration: "none" }}
              >
                {t("shell.guestConnect")}
              </Link>
            )}
          </div>
        </header>

        {/* On a phone the sidebar is hidden, so the sections come back as the
            horizontal row they were before this redesign. */}
        <MobileNav sections={sections} pathname={pathname} />

        <div className="app-content">{children}</div>

        {/* Follows you across screens while a contract is open. */}
        {!mainnet && <EscrowBar />}
      </main>
    </div>
  )
}

/**
 * What a visitor sees where the wallet would be.
 *
 * Says plainly that looking is free and when the wallet will be needed, so
 * nobody has to guess whether clicking a card will cost them something.
 */
function GuestBox({ pathname }: { pathname: string }) {
  const { t } = useI18n()
  return (
    <div className="side-wallet">
      <small>{t("nav.networkLabel", { network: NETWORK })}</small>
      <p className="t-small" style={{ margin: "8px 0 4px", color: "var(--text)" }}>
        {t("shell.guestTitle")}
      </p>
      <p className="t-small" style={{ margin: "0 0 12px" }}>{t("shell.guestHint")}</p>
      <Link
        href={`/login?returnTo=${encodeURIComponent(pathname)}`}
        className="btn-primary btn-sm"
        style={{ width: "100%" }}
      >
        {t("shell.guestConnect")}
      </Link>
      <Link
        href={landingUrl("/get-started")}
        className="t-small"
        style={{ display: "block", marginTop: 10, color: "var(--text)", fontFamily: "var(--mono)", fontSize: 11, textDecoration: "underline", textUnderlineOffset: 3 }}
      >
        {t("shell.guestStart")} →
      </Link>
    </div>
  )
}

function PendingCount({ count }: { count?: number }) {
  const { t } = useI18n()
  if (!count) return null
  return (
    <span className="nav-count" title={`${t("cr.access.waiting")}: ${count}`}>
      {count}
    </span>
  )
}

function MobileNav({
  sections,
  pathname,
}: {
  sections: Section[]
  pathname: string
}) {
  const { t } = useI18n()
  return (
    <nav className="mobile-nav" aria-label={t("nav.label")}>
      {sections.map((s) => (
        <Link key={s.href} href={s.href} aria-current={isSectionActive(s.href, pathname) ? "page" : undefined}>
          {t(s.key)}
          <PendingCount count={s.count} />
        </Link>
      ))}
    </nav>
  )
}
