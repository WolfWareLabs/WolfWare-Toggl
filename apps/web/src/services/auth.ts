import { supabase } from '@/lib/supabase'
import type { Profile } from '@/types'

export interface LoginCredentials {
  email: string
  password: string
}

export interface AuthResponse {
  user: Profile | null
  error: string | null
  isSuspended?: boolean
}

export const authService = {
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
        if (profileError) {
          console.error('Profile fetch error:', profileError)
        }
        return { user: null, error: 'Failed to fetch user profile' }
      }

      // Suspended/deleted users are allowed to authenticate, but the app routes
      // them into the paywall-only screen.
      if (!profile.is_active || profile.deleted_at) {
        return { user: profile as Profile, error: null, isSuspended: true }
      }

      return { user: profile as Profile, error: null }
    } catch (error) {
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

      return profile as Profile | null
    } catch (error) {
      return null
    }
  },

  async getSession() {
    return supabase.auth.getSession()
  },
}
