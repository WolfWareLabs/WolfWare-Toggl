import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { useQueryClient } from '@tanstack/react-query'
import type { Theme } from '@/types'

interface ThemeContextType {
  theme: Theme
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined)

const STORAGE_KEY = 'theme'

function applyThemeToDOM(theme: Theme) {
  const root = document.documentElement
  if (theme === 'dark') {
    root.classList.add('dark')
  } else {
    root.classList.remove('dark')
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const queryClient = useQueryClient()

  // Initialize from localStorage (already applied by the inline script in index.html)
  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored === 'dark' ? 'dark' : 'light'
  })

  // Sync from user profile when it becomes available (source of truth)
  useEffect(() => {
    if (user?.theme && user.theme !== theme) {
      setThemeState(user.theme)
      localStorage.setItem(STORAGE_KEY, user.theme)
      applyThemeToDOM(user.theme)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.theme])

  // Keep DOM in sync whenever theme state changes
  useEffect(() => {
    applyThemeToDOM(theme)
  }, [theme])

  const toggleTheme = useCallback(() => {
    const next: Theme = theme === 'light' ? 'dark' : 'light'

    // Optimistic: update state + DOM + localStorage immediately
    setThemeState(next)
    localStorage.setItem(STORAGE_KEY, next)
    applyThemeToDOM(next)

    // Persist to Supabase in background
    if (user?.id) {
      supabase
        .from('profiles')
        .update({ theme: next })
        .eq('id', user.id)
        .then(() => {
          queryClient.invalidateQueries({ queryKey: ['user'] })
        })
    }
  }, [theme, user?.id, queryClient])

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

/* eslint-disable-next-line react-refresh/only-export-components -- useTheme is the hook for this context */
export function useTheme() {
  const context = useContext(ThemeContext)
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return context
}
