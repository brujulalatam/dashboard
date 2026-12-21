/**
 * The theme for React: the choice the server rendered with, and a setter
 * that applies a new one without a reload. The page reads the cookie on the
 * server (`requestTheme`) and hands it to the island, so the switch shows
 * the right state from the first paint.
 */

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react"
import { applyTheme, DEFAULT_THEME, type Theme } from "@/lib/theme"

type ThemeContextValue = { theme: Theme; setTheme: (theme: Theme) => void }

const ThemeContext = createContext<ThemeContextValue>({ theme: DEFAULT_THEME, setTheme: applyTheme })

export function ThemeProvider({ initial = DEFAULT_THEME, children }: { initial?: Theme; children: ReactNode }) {
  const [theme, setState] = useState<Theme>(initial)
  const setTheme = useCallback((next: Theme) => {
    applyTheme(next)
    setState(next)
  }, [])
  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext)
}
