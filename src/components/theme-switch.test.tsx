/**
 * The theme switch: three states, the server's choice shown from the first
 * render, and a click that applies a new one without a reload.
 */

import { fireEvent, render, screen } from "@testing-library/react"
import { ThemeSwitch } from "@/components/theme-switch"
import { I18nProvider } from "@/lib/i18n"
import { es } from "@/lib/i18n/es"
import { THEME_COOKIE } from "@/lib/theme"
import { ThemeProvider } from "@/lib/theme-context"
import type { Theme } from "@/lib/theme"

function renderSwitch(initial: Theme) {
  return render(
    <I18nProvider initial="es">
      <ThemeProvider initial={initial}>
        <ThemeSwitch />
      </ThemeProvider>
    </I18nProvider>,
  )
}

afterEach(() => {
  document.documentElement.removeAttribute("data-theme")
  document.cookie = `${THEME_COOKIE}=; path=/; max-age=0`
})

describe("ThemeSwitch", () => {
  test("shows the choice the page was rendered with", () => {
    renderSwitch("dark")
    expect(screen.getByRole("group", { name: es["common.theme"] })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: es["common.themeDark"] })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByRole("button", { name: es["common.themeLight"] })).toHaveAttribute("aria-pressed", "false")
  })

  test("a click applies the theme at once and keeps it in the cookie", () => {
    renderSwitch("system")
    fireEvent.click(screen.getByRole("button", { name: es["common.themeDark"] }))
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark")
    expect(document.cookie).toContain(`${THEME_COOKIE}=dark`)
    expect(screen.getByRole("button", { name: es["common.themeDark"] })).toHaveAttribute("aria-pressed", "true")

    fireEvent.click(screen.getByRole("button", { name: es["common.themeSystem"] }))
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false)
    expect(screen.getByRole("button", { name: es["common.themeSystem"] })).toHaveAttribute("aria-pressed", "true")
  })
})
