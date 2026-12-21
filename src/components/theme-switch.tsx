/**
 * Light / dark / system, as the same square segmented control as the
 * language switch next to it: three icons, the active one filled.
 *
 * The choice applies at once (`data-theme` on `<html>`) and is kept in a
 * cookie, so the next page renders in it from the server.
 */

import { useI18n, type Key } from "@/lib/i18n"
import { THEMES, type Theme } from "@/lib/theme"
import { useTheme } from "@/lib/theme-context"

const LABELS: Record<Theme, Key> = {
  light: "common.themeLight",
  dark: "common.themeDark",
  system: "common.themeSystem",
}

function ThemeIcon({ theme }: { theme: Theme }) {
  const common = { width: 13, height: 13, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, "aria-hidden": true }
  if (theme === "light")
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="3" />
        <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" strokeLinecap="round" />
      </svg>
    )
  if (theme === "dark")
    return (
      <svg {...common}>
        <path d="M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.6 5.6 0 1 0 6.8 6.8Z" strokeLinejoin="round" />
      </svg>
    )
  return (
    <svg {...common}>
      <rect x="1.8" y="2.6" width="12.4" height="8.6" rx="1" />
      <path d="M5.5 13.6h5" strokeLinecap="round" />
    </svg>
  )
}

export function ThemeSwitch() {
  const { t } = useI18n()
  const { theme, setTheme } = useTheme()

  return (
    <div
      role="group"
      className="language-toggle theme-toggle"
      aria-label={t("common.theme")}
      style={{ display: "flex", border: "1px solid var(--border2)", flexShrink: 0 }}
    >
      {THEMES.map((option) => {
        const active = option === theme
        const label = t(LABELS[option])
        return (
          <button
            key={option}
            type="button"
            onClick={() => setTheme(option)}
            aria-pressed={active}
            aria-label={label}
            title={label}
            style={{
              display: "grid",
              placeItems: "center",
              padding: "5px 8px",
              border: "none",
              borderRadius: 99,
              cursor: "pointer",
              background: active ? "var(--text)" : "transparent",
              color: active ? "var(--surface)" : "var(--dim)",
              transition: "color .15s, background-color .15s",
            }}
          >
            <ThemeIcon theme={option} />
          </button>
        )
      })}
    </div>
  )
}
