import { useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'
const KEY = 'ip-theme'

/** Light or dark console theme, remembered in this browser. Light is the default. */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'))
  useEffect(() => {
    localStorage.setItem(KEY, theme)
    // Page background behind the frame (overscroll, short pages) follows the theme too
    document.body.style.background = theme === 'dark' ? '#060a24' : '#f4f6fb'
    document.documentElement.style.colorScheme = theme
    // Leaving the console (e.g. signing out to the dark login page) restores the default
    return () => { document.body.style.background = ''; document.documentElement.style.colorScheme = '' }
  }, [theme])
  return [theme, setTheme]
}
