/**
 * The frame shared by /login and /register.
 *
 * The brand board, split: an ink panel on the left with the BRÚJULA
 * lettering, the board's hairline arcs and the promise; the form on white on
 * the right. On a phone the ink panel sits on top, short, the way the
 * landing's hero does. Only the right panel differs between the two doors,
 * so only the right panel is a prop.
 */

import { localDemo } from "@/lib/local-demo"
import { Link } from "@/components/link"
import type { ReactNode } from "react"
import { Norte } from "@/components/norte"
import { BrujulaWordmark } from "@/components/logo/BrujulaWordmark"
import { BrandLines } from "@/components/logo/BrandLines"
import { LangSwitch } from "@/components/lang-switch"
import { ThemeSwitch } from "@/components/theme-switch"
import { useI18n } from "@/lib/i18n"
import { NETWORK_LABEL, landingUrl } from "@/lib/env"

const NETWORK = NETWORK_LABEL

export function AuthFrame({ children }: { children: ReactNode }) {
  const { t } = useI18n()

  return (
    <div className="auth-shell">
      <section className="auth-intro">
        <div className="hidden md:block" style={{ color: "rgba(255,255,255,.55)" }}>
          <BrandLines corners="both" />
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
          <Link href={localDemo ? "/agentes" : landingUrl("/")} aria-label={t("common.home")} style={{ color: "#fff", textDecoration: "none" }}>
            <BrujulaWordmark className="auth-mark" height={32} color="#fff" title="" />
          </Link>
          <span style={{ fontFamily: "var(--mono)", fontSize: 10, letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--dim)" }}>
            <span aria-hidden="true" style={{ color: "#fff" }}>■ </span>
            {t("nav.networkLabel", { network: NETWORK })}
          </span>
        </div>

        <div style={{ maxWidth: 520 }}>
          <Norte />
          <p className="section-label">
            {t("auth.welcome")}
          </p>
          <h1>
            {t("auth.heroA")}{" "}
            <span style={{ color: "var(--moon)" }}>
              {t("auth.heroB")} {t("auth.heroC")}
            </span>
          </h1>
          <p className="t-intro auth-intro-copy" style={{ marginTop: 18 }}>{t(localDemo ? "auth.demoIntro" : "auth.heroIntro")}</p>
        </div>

        <div className="auth-trust">
          <span aria-hidden="true" style={{ color: "#fff" }}>■</span>
          <span>{t("auth.trust")}</span>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-panel-inner">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 28 }}>
            <Link href={localDemo ? "/agentes" : landingUrl("/")} className="back-action" style={{ margin: 0, textDecoration: "none" }}>
              ← {t("common.home")}
            </Link>
            <div style={{ display: "flex", gap: 8 }}>
              <ThemeSwitch />
              <LangSwitch />
            </div>
          </div>
          {children}
        </div>
      </section>
    </div>
  )
}
