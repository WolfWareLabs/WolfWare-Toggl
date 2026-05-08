import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { authService } from '@/services/auth'
import type { Profile } from '@/types'

interface AuthContextType {
  user: Profile | null
  loading: boolean
  login: (email: string, password: string) => Promise<{ error: string | null; isSuspended?: boolean }>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
  isAdmin: boolean
  isSuperadmin: boolean
  mustChangePassword: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const userRef = useRef<Profile | null>(null)
  userRef.current = user

  useEffect(() => {
    let mounted = true
    let resolved = false
    let initialSessionProcessed = false
    // Declared before resolveAuth so resolveAuth can clear it; assigned after subscription
    // eslint-disable-next-line prefer-const
    let safetyTimeoutId: ReturnType<typeof setTimeout>

    const resolveAuth = (profile: Profile | null) => {
      if (!mounted || resolved) return
      resolved = true
      clearTimeout(safetyTimeoutId)
      setUser(profile)
      setLoading(false)
    }

    const fetchProfileAndResolve = async () => {
      const profilePromise = authService.getCurrentUser()
      const timeout = new Promise<Profile | null>((r) => setTimeout(() => r(null), 8000))
      const profile = await Promise.race([profilePromise, timeout])
      if (!mounted || resolved) return
      resolveAuth(profile)
    }

    // INITIAL_SESSION with session = fast path (use immediately)
    // INITIAL_SESSION with null = unreliable, fall back to delayed getSession with retry
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return

      // SIGNED_IN can fire before INITIAL_SESSION on refresh. If we handle it and getCurrentUser
      // returns null, we'd set loading=false with user=null = login flash. Only INITIAL_SESSION
      // drives initial load; ignore other events until we've processed it.
      if (event !== 'INITIAL_SESSION' && !initialSessionProcessed) return

      if (event === 'INITIAL_SESSION') {
        initialSessionProcessed = true
        if (session?.user) {
          await fetchProfileAndResolve()
          return
        }
        // Null session - may be false negative. Delay + retry getSession.
        const tryGetSession = async (attempt: number) => {
          await new Promise((r) => setTimeout(r, attempt === 0 ? 400 : 250))
          if (!mounted || resolved) return
          const { data: { session: s } } = await authService.getSession()
          if (!mounted || resolved) return
          if (s?.user) {
            await fetchProfileAndResolve()
          } else if (attempt < 2) {
            tryGetSession(attempt + 1)
          } else {
            resolveAuth(null)
          }
        }
        tryGetSession(0)
        return
      }

      if (event === 'TOKEN_REFRESHED') return

      if (event === 'SIGNED_OUT' || (event as string) === 'USER_DELETED') {
        setUser(null)
        setLoading(false)
        return
      }

      if (session?.user) {
        if (event === 'SIGNED_IN' && userRef.current?.id === session.user.id) return

        const profilePromise = authService.getCurrentUser()
        const timeout = new Promise<Profile | null>((r) => setTimeout(() => r(null), 5000))
        const profile = await Promise.race([profilePromise, timeout])
        if (!mounted) return
        if (profile) setUser(profile)
        else if (!userRef.current && event !== 'SIGNED_IN') setUser(null)
        setLoading(false)
      } else {
        setLoading(false)
      }
    })

    // Safety: if INITIAL_SESSION never fires (edge case), resolve after 5s
    safetyTimeoutId = setTimeout(() => {
      if (resolved) return
      authService.getSession().then(({ data: { session } }) => {
        if (!mounted || resolved) return
        if (session?.user) {
          fetchProfileAndResolve()
        } else {
          resolveAuth(null)
        }
      })
    }, 5000)

    return () => {
      mounted = false
      clearTimeout(safetyTimeoutId)
      subscription.unsubscribe()
    }
  }, [])

  const login = async (email: string, password: string) => {
    const { user: loggedInUser, error, isSuspended } = await authService.login({ email, password })
    if (loggedInUser) {
      setUser(loggedInUser)
    }
    return { error, isSuspended }
  }

  const logout = async () => {
    await authService.logout()
    setUser(null)
  }

  const refreshUser = async () => {
    const profile = await authService.getCurrentUser()
    setUser(profile)
  }

  const value: AuthContextType = {
    user,
    loading,
    login,
    logout,
    refreshUser,
    isAdmin: user?.role === 'admin',
    isSuperadmin: user?.role === 'superadmin',
    mustChangePassword: user?.must_change_password === true,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

/* eslint-disable-next-line react-refresh/only-export-components -- useAuth is the hook for this context */
export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
