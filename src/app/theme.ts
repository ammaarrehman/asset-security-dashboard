import { useCallback, useEffect, useState } from 'react'

export type ThemeChoice = 'system' | 'light' | 'dark'
export const themeKey = 'asset-security-dashboard.theme'
export const themeChoices: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'Match system' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

export function readTheme(): ThemeChoice {
  try {
    const saved = window.localStorage.getItem(themeKey)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  } catch {
    return 'system'
  }
}

/** Applies a choice: an explicit theme sets data-theme; "system" removes it so the media query decides. */
export function applyTheme(choice: ThemeChoice) {
  const root = document.documentElement
  if (choice === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', choice)
  try {
    if (choice === 'system') window.localStorage.removeItem(themeKey)
    else window.localStorage.setItem(themeKey, choice)
  } catch { /* storage blocked: the choice lasts for this page only */ }
}

export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(readTheme)
  const choose = useCallback((next: ThemeChoice) => {
    applyTheme(next)
    setChoice(next)
  }, [])
  // Another tab changed the theme.
  useEffect(() => {
    const sync = (event: StorageEvent) => { if (event.key === themeKey || event.key === null) { const next = readTheme(); applyTheme(next); setChoice(next) } }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  return { choice, choose }
}
