import type { SupabaseClient } from '@supabase/supabase-js'
import type { Profile } from '../types'

export interface LoginCredentials {
  email: string
  password: string
}

export interface AuthResponse {
  user: Profile | null
  error: string | null
}

export function createAuthService(supabase: SupabaseClient) {
  return {
    async login(credentials: LoginCredentials): Promise<AuthResponse> {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: credentials.email,
          password: credentials.password,
        })

        if (error) {
          return { user: null, error: error.message }
        }

        if (!data.user) {
          return { user: null, error: 'Login failed' }
        }

        // Fetch user profile
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', data.user.id)
          .single()

        if (profileError || !profile) {
          return { user: null, error: 'Failed to fetch user profile' }
        }

        if (!profile.is_active) {
          await supabase.auth.signOut()
          return { user: null, error: 'Account is inactive' }
        }

        return { user: profile as Profile, error: null }
      } catch {
        return { user: null, error: 'An unexpected error occurred' }
      }
    },

    async logout(): Promise<void> {
      await supabase.auth.signOut()
    },

    async getCurrentUser(): Promise<Profile | null> {
      try {
        const { data: { user }, error: getUserError } = await supabase.auth.getUser()
        if (getUserError || !user) {
          return null
        }

        // Retry logic for profile fetch (up to 2 retries)
        let profile = null
        let profileError = null
        const maxRetries = 2

        for (let attempt = 0; attempt <= maxRetries; attempt++) {
          const result = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .single()

          profile = result.data
          profileError = result.error

          // If successful or not a retryable error, break
          if (profile || (profileError && profileError.code !== 'PGRST301' && profileError.code !== 'PGRST116')) {
            break
          }

          // Wait before retry (exponential backoff)
          if (attempt < maxRetries) {
            await new Promise(resolve => setTimeout(resolve, 100 * Math.pow(2, attempt)))
          }
        }

        if (profileError || !profile) {
          // If it's a permission error (RLS blocking), don't sign out - might be temporary
          if (profileError?.code === 'PGRST116' || profileError?.code === '42501') {
            return null
          }
          return null
        }

        // If user is inactive, sign them out and return null
        if (!profile.is_active) {
          await supabase.auth.signOut()
          return null
        }

        return profile as Profile | null
      } catch {
        return null
      }
    },

    async getSession() {
      return supabase.auth.getSession()
    },

    onAuthStateChange(callback: Parameters<typeof supabase.auth.onAuthStateChange>[0]) {
      return supabase.auth.onAuthStateChange(callback)
    },
  }
}

export type AuthService = ReturnType<typeof createAuthService>
