/**
 * ES / EN, as a square two-state switch — the landing's toggle.
 *
 * A segmented control rather than a dropdown: with two options a select
 * costs a click to show the user what they already know. The active one is
 * filled; on a dark panel the tokens invert, so it needs no dark variant.
 */

import { LANGS, useI18n, type Lang } from "@/lib/i18n"

const NAMES: Record<Lang, string> = { es: "ES", en: "EN" }
const FULL: Record<Lang, string> = { es: "Español", en: "English" }

export function LangSwitch() {
  const { lang, setLang, t } = useI18n()

  return (
    <div
      role="group"
      className="language-toggle"
      aria-label={t("common.language")}
      style={{ display: "flex", border: "1px solid var(--border2)", flexShrink: 0 }}
    >
      {LANGS.map((l) => {
        const active = l === lang
        return (
          <button
            key={l}
            type="button"
            onClick={() => setLang(l)}
            aria-pressed={active}
            // The short label is what people read; the full language name is
            // what a screen reader announces.
            aria-label={FULL[l]}
            title={FULL[l]}
            style={{
              fontFamily: "var(--mono)",
              fontSize: 11,
              letterSpacing: ".06em",
              padding: "5px 9px",
              border: "none",
              borderRadius: 99,
              cursor: "pointer",
              background: active ? "var(--text)" : "transparent",
              color: active ? "var(--surface)" : "var(--dim)",
              transition: "color .15s, background-color .15s",
            }}
          >
            {NAMES[l]}
          </button>
        )
      })}
    </div>
  )
}
