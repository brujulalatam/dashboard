/**
 * The 404.
 *
 * Without it a mistyped address got the framework's built-in page: the word
 * "404", in English regardless of the language, and no way back other than
 * the browser's back button.
 *
 * It renders outside every frame, so it carries its own: the brand board's
 * ink panel, the lettering, the hairline lines, and two ways back.
 */

import { Link } from "@/components/link"
import { useI18n } from "@/lib/i18n"
import { BrujulaWordmark } from "@/components/logo/BrujulaWordmark"
import { BrandLines } from "@/components/logo/BrandLines"
import { LangSwitch } from "@/components/lang-switch"
import { landingUrl } from "@/lib/env"

export default function NotFound() {
  const { t } = useI18n()

  return (
    <div className="is-dark" style={{ position: "relative", minHeight: "100vh", background: "var(--ink)", color: "#fff", overflow: "hidden" }}>
      <div style={{ color: "rgba(255,255,255,.55)" }}>
        <BrandLines corners="both" />
      </div>

      <header
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          height: 64,
          padding: "0 clamp(20px, 4vw, 40px)",
          borderBottom: "1px solid rgba(255,255,255,.07)",
        }}
      >
        <Link href={landingUrl("/")} aria-label="Brújula" style={{ color: "#fff", textDecoration: "none" }}>
          <BrujulaWordmark height={20} color="#fff" title="" />
        </Link>
        <LangSwitch />
      </header>

      <main
        style={{
          position: "relative",
          maxWidth: 760,
          padding: "clamp(64px, 14vh, 140px) clamp(20px, 4vw, 40px) 96px",
        }}
      >
        <p className="section-label">
          <span style={{ color: "#fff" }}>[ ]</span> {t("notFound.kicker")}
        </p>
        <p
          aria-hidden="true"
          style={{ fontFamily: "var(--mono)", fontSize: "clamp(64px, 14vw, 140px)", lineHeight: 1, margin: "18px 0 8px", letterSpacing: "-0.04em" }}
        >
          404
        </p>
        <h1 className="t-h2" style={{ fontWeight: 400, fontSize: "clamp(26px, 4vw, 40px)" }}>{t("notFound.title")}</h1>
        <p className="t-intro" style={{ marginBottom: 32, maxWidth: 520 }}>{t("notFound.intro")}</p>

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Link href={landingUrl("/")} className="btn-primary btn-inline" style={{ textDecoration: "none" }}>
            {t("notFound.home")}
          </Link>
          <Link href="/agentes" className="btn-ghost btn-inline" style={{ textDecoration: "none" }}>
            {t("notFound.agents")}
          </Link>
        </div>
      </main>
    </div>
  )
}
