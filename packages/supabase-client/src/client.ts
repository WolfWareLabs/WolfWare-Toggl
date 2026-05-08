import { createClient, SupabaseClient } from '@supabase/supabase-js'

export interface StorageAdapter {
  getItem: (key: string) => string | null | Promise<string | null>
  setItem: (key: string, value: string) => void | Promise<void>
  removeItem: (key: string) => void | Promise<void>
}

export interface CreateSupabaseClientOptions {
  url: string
  anonKey: string
  storage?: StorageAdapter
  /**
   * Whether to detect session from URL hash.
   * Should be false for mobile apps, can be true for web apps that use OAuth.
   * Defaults to false.
   */
  detectSessionInUrl?: boolean
}

/**
 * Creates a Supabase client with the specified configuration.
 * 
 * For web: Use the web storage adapter (localStorage)
 * For mobile: Use the native storage adapter (SecureStore/Keychain)
 * 
 * Session tokens are automatically persisted and refreshed.
 */
export function createSupabaseClient(options: CreateSupabaseClientOptions): SupabaseClient {
  const { url, anonKey, storage, detectSessionInUrl = false } = options

  return createClient(url, anonKey, {
    auth: {
      storage: storage,
      autoRefreshToken: true,      // Automatically refresh tokens before expiry
      persistSession: true,        // Persist session to storage (Keychain on iOS)
      detectSessionInUrl,          // Usually false for mobile
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  })
}

export type { SupabaseClient }
